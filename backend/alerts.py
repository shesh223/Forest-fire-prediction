import os
import json
import logging
import asyncio
from datetime import datetime
from typing import Dict, Any, Optional

try:
    from twilio.rest import Client
except ImportError:
    Client = None

logger = logging.getLogger("forest-fire-alerts")

SETTINGS_PATH = os.path.join(os.path.dirname(__file__), "settings.json")

def load_settings() -> Dict[str, Any]:
    if os.path.exists(SETTINGS_PATH):
        try:
            with open(SETTINGS_PATH, "r") as f:
                return json.load(f)
        except Exception as e:
            logger.error(f"Error reading settings in alerts: {e}")
    return {
        "phone_number": "",
        "twilio_sid": "",
        "twilio_token": "",
        "twilio_sender": ""
    }

def save_settings(settings: Dict[str, Any]):
    try:
        with open(SETTINGS_PATH, "w") as f:
            json.dump(settings, f, indent=2)
    except Exception as e:
        logger.error(f"Error saving settings in alerts: {e}")


def get_dominant_risk_factor(temperature: float, relative_humidity: float, wind_speed: float, wind_gust: float) -> str:
    """
    Determines the dominant risk factor by measuring which weather parameter
    is furthest from its nominal safe value.
    """
    # Normalized risk metrics:
    # Temperature: nominal safe 15°C
    t_norm = max(0.0, (temperature - 15.0) / 25.0)
    # Humidity: nominal safe 70%
    rh_norm = max(0.0, (70.0 - relative_humidity) / 55.0)
    # Wind: nominal safe 2 m/s
    effective_wind = wind_speed + 0.5 * wind_gust
    w_norm = max(0.0, (effective_wind - 2.0) / 13.0)
    
    factors = [
        (t_norm, f"extreme temperature of {temperature:.1f}°C"),
        (rh_norm, f"low relative humidity of {relative_humidity:.1f}%"),
        (w_norm, f"heavy wind speed of {effective_wind:.1f} m/s")
    ]
    # Return the factor text that has the highest normalized weight
    return max(factors, key=lambda x: x[0])[1]

def send_twilio_sms(message_body: str) -> str:
    """
    Synchronously dispatches SMS using the Twilio credentials from settings.json.
    Returns status: "SUCCESS", "FAILED: <error>", or "SKIPPED: Not configured"
    """
    settings = load_settings()
    phone = settings.get("phone_number")
    sid = settings.get("twilio_sid")
    token = settings.get("twilio_token")
    sender = settings.get("twilio_sender")
    
    if not (phone and sid and token and sender):
        logger.warning("SMS Dispatch Skipped: Twilio settings are incomplete.")
        return "SKIPPED: Twilio not configured"
        
    if not Client:
        logger.error("Twilio client module is not installed.")
        return "FAILED: twilio client package not installed"
        
    try:
        logger.info(f"Attempting to dispatch Twilio SMS to {phone}...")
        client = Client(sid, token)
        message = client.messages.create(
            body=message_body,
            from_=sender,
            to=phone
        )
        logger.info(f"Twilio SMS sent successfully. Message SID: {message.sid}")
        return "SUCCESS"
    except Exception as e:
        logger.error(f"Failed to dispatch Twilio SMS: {e}")
        return f"FAILED: {str(e)}"

async def dispatch_alert_async(
    latitude: float, 
    longitude: float, 
    risk_score: float, 
    temperature: float, 
    relative_humidity: float, 
    wind_speed: float, 
    wind_gust: float
) -> Dict[str, Any]:
    """
    Asynchronously triggers the SMS dispatch and formats the payload.
    """
    # 1. Identify dominant risk factor
    dominant_factor = get_dominant_risk_factor(temperature, relative_humidity, wind_speed, wind_gust)
    
    # 2. Format risk percentage
    risk_percentage = round(risk_score * 100, 1)
    
    # 3. Message template matching requirement:
    # "There is a chance of [X]% forest fire prediction due to [Dominant Risk Factor] in this [Name/Coordinates of Area]."
    area_name = f"Grid Area ({latitude:.4f}, {longitude:.4f})"
    message_body = (
        f"There is a chance of {risk_percentage}% forest fire prediction due to "
        f"{dominant_factor} in this {area_name}."
    )
    
    # 4. Asynchronously send SMS using thread pool to prevent blocking the event loop
    logger.info(f"Triggering async alert routine for risk {risk_percentage}% at {latitude}, {longitude}...")
    sms_status = await asyncio.to_thread(send_twilio_sms, message_body)
    
    alert_payload = {
        "timestamp": datetime.now().isoformat(),
        "latitude": latitude,
        "longitude": longitude,
        "risk_score": risk_score,
        "message": message_body,
        "dispatched_via": [f"Twilio SMS ({sms_status})"]
    }
    
    return alert_payload
