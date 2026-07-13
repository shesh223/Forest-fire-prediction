import os
import pickle
import math
import random
import asyncio
import logging
import json
from datetime import datetime
from contextlib import asynccontextmanager
from typing import List, Dict, Any, Optional

import numpy as np
import pandas as pd
from fastapi import FastAPI, BackgroundTasks, HTTPException, Body
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field
import httpx

from alerts import dispatch_alert_async, load_settings, SETTINGS_PATH, save_settings

# Setup logging
logging.basicConfig(level=logging.INFO, format="%(asctime)s [%(levelname)s] %(message)s")
logger = logging.getLogger("forest-fire-backend")

# Global variables
model = None
latest_grid_weather: List[Dict[str, Any]] = []
latest_predictions: List[Dict[str, Any]] = []
active_alerts: List[Dict[str, Any]] = []
anomaly_mode: bool = False  # default: safe mode, triggers user location default view
last_grid_status_nominal: Optional[bool] = None

# Model path
MODEL_PATH = os.path.join(os.path.dirname(os.path.dirname(__file__)), "ai_core", "fire_model.pkl")

# Mathematical predictive threshold engine
def calculate_fire_risk(
    temperature: float, 
    relative_humidity: float, 
    wind_speed: float, 
    wind_gust: float, 
    precipitation_rate: float
) -> float:
    """
    Calculates aggregated fire risk (0.0 to 1.0) using weather inputs.
    High wind speeds, high temperatures, and low relative humidity scale
    the prediction linearly toward maximum threat. Precipitation suppresses risk.
    """
    # Temperature Factor: scales from 15°C (0.0) to 40°C (1.0)
    t_factor = max(0.0, min(1.0, (temperature - 15.0) / 25.0))
    
    # Humidity Factor: scales from 70% RH (0.0) down to 15% RH (1.0)
    rh_factor = max(0.0, min(1.0, (70.0 - relative_humidity) / 55.0))
    
    # Wind Factor: effective wind (including 50% gust weight) from 2 m/s (0.0) to 15 m/s (1.0)
    effective_wind = wind_speed + 0.5 * wind_gust
    w_factor = max(0.0, min(1.0, (effective_wind - 2.0) / 13.0))
    
    # Precipitation suppression factor: 2.0 mm/hr completely extinguishes fire risk
    p_factor = max(0.0, min(1.0, 1.0 - (precipitation_rate / 2.0)))
    
    # Combined weighted risk
    risk = (0.4 * t_factor + 0.4 * rh_factor + 0.2 * w_factor) * p_factor
    return round(risk, 4)

# Live Weather Ingestion Pipeline
async def fetch_live_weather(lat: float, lon: float) -> Dict[str, Any]:
    """
    Connects to OpenWeatherMap if an API key is configured.
    Otherwise, falls back to the keyless free Open-Meteo API.
    """
    settings = load_settings()
    owm_key = settings.get("openweathermap_api_key")
    
    if owm_key:
        url = f"https://api.openweathermap.org/data/2.5/weather?lat={lat}&lon={lon}&appid={owm_key}&units=metric"
        try:
            logger.info(f"Ingesting live weather from OpenWeatherMap for Lat: {lat}, Lon: {lon}...")
            async with httpx.AsyncClient() as client:
                response = await client.get(url, timeout=5.0)
                if response.status_code == 200:
                    data = response.json()
                    temp = data["main"]["temp"]
                    humidity = data["main"]["humidity"]
                    wind_speed = data["wind"]["speed"]
                    wind_gust = data["wind"].get("gust", wind_speed)
                    rain_data = data.get("rain", {})
                    precip_rate = rain_data.get("1h", 0.0)
                    
                    return {
                        "source": "OpenWeatherMap",
                        "temperature": temp,
                        "relative_humidity": humidity,
                        "wind_speed": wind_speed,
                        "wind_gust": wind_gust,
                        "precipitation_rate": precip_rate
                    }
        except Exception as e:
            logger.error(f"OpenWeatherMap API request failed: {e}. Falling back to Open-Meteo.")

    # Default Meteorological Ingestion: Open-Meteo
    url = f"https://api.open-meteo.com/v1/forecast?latitude={lat}&longitude={lon}&current=temperature_2m,relative_humidity_2m,wind_speed_10m,wind_gusts_10m,precipitation&timezone=auto"
    logger.info(f"Ingesting live weather from Open-Meteo API for Lat: {lat}, Lon: {lon}...")
    async with httpx.AsyncClient() as client:
        response = await client.get(url, timeout=5.0)
        if response.status_code != 200:
            raise HTTPException(status_code=502, detail="Failed to fetch weather from live meteorological services.")
        data = response.json()
        current = data["current"]
        
        # Open-Meteo returns wind values in km/h. Convert to m/s.
        wind_speed_kmh = current["wind_speed_10m"]
        wind_gust_kmh = current.get("wind_gusts_10m", wind_speed_kmh)
        
        return {
            "source": "Open-Meteo",
            "temperature": current["temperature_2m"],
            "relative_humidity": current["relative_humidity_2m"],
            "wind_speed": round(wind_speed_kmh / 3.6, 2),
            "wind_gust": round(wind_gust_kmh / 3.6, 2),
            "precipitation_rate": current.get("precipitation", 0.0)
        }

# Pydantic models for request/response
class WeatherCellInput(BaseModel):
    latitude: float = Field(..., ge=-90.0, le=90.0)
    longitude: float = Field(..., ge=-180.0, le=180.0)
    month: int = Field(..., ge=1, le=12)
    temperature: float
    relative_humidity: float = Field(..., ge=0.0, le=100.0)
    wind_speed: float = Field(..., ge=0.0)
    precipitation_7days: float = Field(..., ge=0.0)

class PredictRequest(BaseModel):
    grid: List[WeatherCellInput]

class PredictionResult(BaseModel):
    latitude: float
    longitude: float
    risk_score: float
    temperature: float
    relative_humidity: float
    wind_speed: float
    wind_gust: float
    precipitation_rate: float
    precipitation_7days: float
    spread_rate: float
    source: str = "Simulated"

class AlertPayload(BaseModel):
    timestamp: str
    latitude: float
    longitude: float
    risk_score: float
    message: str
    dispatched_via: List[str]

class SettingsUpdateModel(BaseModel):
    phone_number: str
    twilio_sid: str
    twilio_token: str
    twilio_sender: str
    openweathermap_api_key: Optional[str] = ""

# Spatial weather simulator
def simulate_spatial_weather(with_anomaly: bool) -> List[Dict[str, Any]]:
    """
    Generates a coherent weather matrix for Lat: [10.0, 15.0] and Lon: [75.0, 80.0]
    split into 0.5-degree cells (11 x 11 = 121 coordinates).
    Includes a moving hot/dry anomaly center when with_anomaly is True.
    """
    grid = []
    current_month = datetime.now().month
    
    # Anomaly center shifts with epoch timestamp
    t = datetime.now().timestamp()
    anomaly_lat = 12.5 + 1.2 * math.sin(t / 200.0)
    anomaly_lon = 77.5 + 1.2 * math.cos(t / 200.0)
    
    lats = np.arange(10.0, 15.01, 0.5)
    lons = np.arange(75.0, 80.01, 0.5)
    
    for lat in lats:
        for lon in lons:
            lat = round(float(lat), 2)
            lon = round(float(lon), 2)
            
            if with_anomaly:
                dist = math.sqrt((lat - anomaly_lat) ** 2 + (lon - anomaly_lon) ** 2)
                base_temp = 26.0 + 2.0 * math.sin(lat)
                base_RH = 65.0 - 3.0 * math.cos(lon)
                base_wind = 2.5 + 0.5 * math.sin(lat + lon)
                
                temp = base_temp + 12.0 * math.exp(-dist / 1.5) + random.uniform(-0.5, 0.5)
                RH = max(5.0, base_RH - 50.0 * math.exp(-dist / 1.5) + random.uniform(-2.0, 2.0))
                wind = base_wind + 7.0 * math.exp(-dist / 1.0) + random.uniform(-0.3, 0.3)
                wind_gust = wind + random.uniform(2.0, 5.0)
                precip = max(0.0, random.uniform(0.0, 10.0) - 9.5)
                if dist < 0.5:
                    precip = 0.0
            else:
                # Nominal coordinates (cool, humid, rainy, safe)
                temp = 21.0 + random.uniform(-1.0, 1.0)
                RH = 75.0 + random.uniform(-4.0, 4.0)
                wind = 2.0 + random.uniform(-0.5, 0.5)
                wind_gust = wind + random.uniform(0.5, 2.0)
                precip = random.uniform(0.5, 3.0)
                
            grid.append({
                "latitude": lat,
                "longitude": lon,
                "month": current_month,
                "temperature": round(temp, 2),
                "relative_humidity": round(RH, 2),
                "wind_speed": round(wind, 2),
                "wind_gust": round(wind_gust, 2),
                "precipitation_rate": round(precip, 2),
                "precipitation_7days": round(precip * 7.0, 2)
            })
            
    return grid

# Background simulator loop
async def weather_simulator_loop():
    global latest_grid_weather, latest_predictions, last_grid_status_nominal
    logger.info("Starting background weather grid simulator and inference worker...")
    
    while True:
        try:
            # 1. Simulate latest weather grid (depends on anomaly_mode flag)
            grid_weather = simulate_spatial_weather(with_anomaly=anomaly_mode)
            latest_grid_weather = grid_weather
            
            # 2. Run inference (math threshold calculation + ML fallback reference)
            predictions = []
            for cell in grid_weather:
                # Compute risk percentage using our threshold engine (primary)
                risk_score = calculate_fire_risk(
                    cell["temperature"],
                    cell["relative_humidity"],
                    cell["wind_speed"],
                    cell["wind_gust"],
                    cell["precipitation_rate"]
                )
                
                # Spread rate estimation formula
                spread_rate = round(cell["wind_speed"] * 1.5 + max(0, cell["temperature"] - 20) * 0.2, 2)
                
                predictions.append({
                    **cell,
                    "risk_score": risk_score,
                    "spread_rate": spread_rate,
                    "source": "Predictive Threshold Engine"
                })
            
            latest_predictions = predictions
            logger.info(f"Updated predictions for {len(predictions)} cells. Anomaly mode: {anomaly_mode}")
            
            # 3. Twilio red alert check (risk_score > 0.90)
            high_risk_found = False
            for pred in predictions:
                if pred["risk_score"] > 0.90:
                    high_risk_found = True
                    # Avoid duplicated alerts inside 120s
                    already_flagged = any(
                        a["latitude"] == pred["latitude"] and 
                        a["longitude"] == pred["longitude"] and
                        (datetime.now() - datetime.fromisoformat(a["timestamp"])).total_seconds() < 120
                        for a in active_alerts
                    )
                    if not already_flagged:
                        # Asynchronous dispatch
                        alert_payload = await dispatch_alert_async(
                            pred["latitude"],
                            pred["longitude"],
                            pred["risk_score"],
                            pred["temperature"],
                            pred["relative_humidity"],
                            pred["wind_speed"],
                            pred["wind_gust"]
                        )
                        active_alerts.insert(0, alert_payload)
                        if len(active_alerts) > 100:
                            active_alerts.pop()
                            
            if not high_risk_found:
                if last_grid_status_nominal is not True:
                    logger.info("Through analysing all areas, no forest fires are predicted. Matrix is safe.")
                    last_grid_status_nominal = True
            else:
                last_grid_status_nominal = False
                
        except Exception as e:
            logger.error(f"Error in background simulator loop: {e}", exc_info=True)
            
        await asyncio.sleep(8)  # Faster cycle for dynamic UI updates

# Lifespan
@asynccontextmanager
async def lifespan(app: FastAPI):
    global model
    logger.info(f"Loading fire model from {MODEL_PATH}...")
    try:
        if os.path.exists(MODEL_PATH):
            with open(MODEL_PATH, "rb") as f:
                model = pickle.load(f)
            logger.info("Model loaded successfully!")
        else:
            logger.warning(f"Model file not found at {MODEL_PATH}. pure predictive calculations active.")
    except Exception as e:
        logger.error(f"Error loading model: {e}. using threshold engine.")
        
    # Build initial matrix
    grid_weather = simulate_spatial_weather(with_anomaly=anomaly_mode)
    global latest_grid_weather, latest_predictions
    latest_grid_weather = grid_weather
    
    predictions = []
    for cell in grid_weather:
        risk_score = calculate_fire_risk(
            cell["temperature"],
            cell["relative_humidity"],
            cell["wind_speed"],
            cell["wind_gust"],
            cell["precipitation_rate"]
        )
        spread_rate = round(cell["wind_speed"] * 1.5 + max(0, cell["temperature"] - 20) * 0.2, 2)
        predictions.append({
            **cell,
            "risk_score": risk_score,
            "spread_rate": spread_rate,
            "source": "Predictive Threshold Engine"
        })
    latest_predictions = predictions
    logger.info("Initial matrix forecast calculated.")
    
    sim_task = asyncio.create_task(weather_simulator_loop())
    yield
    sim_task.cancel()
    try:
        await sim_task
    except asyncio.CancelledError:
        pass

app = FastAPI(
    title="Geospatial Forest Fire Risk Prediction API",
    version="2.0.0",
    description="FastAPI backend supplying live weather forecasting and aggregated fire risk thresholding.",
    lifespan=lifespan
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Endpoints
@app.get("/")
def read_root():
    return {
        "status": "online",
        "service": "Forest Fire Risk API",
        "anomaly_mode_active": anomaly_mode,
        "grid_cells_monitored": len(latest_grid_weather),
        "active_alerts_logged": len(active_alerts)
    }

@app.get("/api/predict-grid", response_model=List[PredictionResult])
def get_predict_grid():
    """
    Returns latest computed grid calculations.
    """
    if not latest_predictions:
        raise HTTPException(status_code=503, detail="Simulated grid results not available yet.")
    return latest_predictions

@app.get("/api/weather")
async def get_live_coordinate_weather(lat: float, lon: float):
    """
    Ingests live parameters for current location or custom coordinate
    and calculates aggregated risk.
    """
    try:
        weather_metrics = await fetch_live_weather(lat, lon)
        risk = calculate_fire_risk(
            weather_metrics["temperature"],
            weather_metrics["relative_humidity"],
            weather_metrics["wind_speed"],
            weather_metrics["wind_gust"],
            weather_metrics["precipitation_rate"]
        )
        return {
            **weather_metrics,
            "risk_score": risk,
            "timestamp": datetime.now().isoformat()
        }
    except Exception as e:
        logger.error(f"Error fetching live weather for Lat: {lat}, Lon: {lon}: {e}")
        raise HTTPException(status_code=500, detail=f"Failed to fetch live weather: {str(e)}")

@app.get("/api/alerts", response_model=List[AlertPayload])
def get_alerts():
    return active_alerts

@app.get("/api/anomaly-mode")
def get_anomaly_mode():
    return {"anomaly_mode": anomaly_mode}

@app.post("/api/anomaly-mode")
def set_anomaly_mode(payload: Dict[str, bool] = Body(...)):
    global anomaly_mode
    anomaly_mode = payload.get("anomaly_mode", False)
    logger.info(f"Anomaly mode updated to {anomaly_mode}")
    return {"anomaly_mode": anomaly_mode}

@app.get("/api/settings")
def get_backend_settings():
    return load_settings()

@app.post("/api/settings")
def update_backend_settings(settings: SettingsUpdateModel):
    current = load_settings()
    current.update(settings.model_dump())
    save_settings(current)
    return {"status": "SUCCESS", "settings": current}

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="127.0.0.1", port=8000, reload=True)
