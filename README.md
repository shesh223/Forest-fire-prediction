# IGNIS: Geospatial Forest Fire Prediction & Live Telemetry Engine

IGNIS is a premium, high-tech geospatial monitoring dashboard designed to predict, simulate, and alert operators about wildfire hazards. Integrating **Machine Learning (XGBoost)**, a **Mathematical Predictive Threshold Engine**, and **Live Meteorological Telemetry**, the platform monitors a high-resolution grid in real-time, displays heat indices on an interactive map, and dispatches instant Twilio SMS warnings for high-threat coordinate zones.

---

## 🌌 Project Overview & Capabilities

IGNIS bridges the gap between raw weather datasets and actionable emergency responses. The application performs the following primary tasks:
1. **Continuous Bounding Grid Simulation**: Monitors a $121$-cell coordinate grid covering **$10.0^\circ\text{N}$ to $15.0^\circ\text{N}$** and **$75.0^\circ\text{E}$ to $80.0^\circ\text{E}$** (Southern/Western India region, step size of $0.5^\circ$).
2. **Predictive Risk Assessment**: Combines a calibrated mathematical index with a trained machine learning model to compute real-time fire probability.
3. **Twilio SMS Alert System**: Dispatches SMS warnings to responders containing details about the exact location and the dominant weather factor causing the hazard when risk metrics exceed $90\%$.
4. **Dynamic Anomaly Simulation**: Simulates a moving hot/dry air mass across the region to test telemetry triggers.
5. **Interactive Mapping Canvas**: Color-codes grid cells (Low, Moderate, and High Risk) on a customized Leaflet dark theme map.
6. **Global Geocoding Place Search**: Allows users to search for any address or city globally using the Nominatim OpenStreetMap API, fetch live weather from Open-Meteo/OpenWeatherMap, and immediately calculate the local fire ignition risk index.

---

## 🏗️ System Architecture

The application is structured as a decoupled full-stack architecture:

```mermaid
graph TD
    A[React Leaflet Frontend] <-->|HTTP / REST API| B[FastAPI Backend Engine]
    B -->|Periodic Telemetry Ingestion| C[Meteorological APIs: Open-Meteo / OpenWeatherMap]
    B -->|Pickle Load| D[AI Core: XGBoost Classifier]
    B -->|Synchronous Dispatch| E[Twilio SMS Gateway]
    B -->|Live Sync| F[Local Settings: settings.json]
    G[UCI Forest Fires Dataset] -->|Training Pipeline| H[train_model.py] -->|Generates Model| D
```

### 1. Frontend Layer (React + Vite + Tailwind CSS)
* **`Dashboard.jsx`**: Controls global states, active search models, simulator states, server checks, and statistics (e.g. Max Risk, At-Risk cells count).
* **`FireMap.jsx`**: Incorporates Leaflet for plotting the geospatial grid overlays. Includes custom animated SVG ripple markers for the user's GPS position and search target positions.
* **`AlertPanel.jsx`**:
  * Displays details for at-risk zones (Risk $\ge 40\%$).
  * Houses the **System Telemetry Logs** terminal console that logs real-time API responses and weather details.
  * Provides a form to configure and modify Twilio SMS settings dynamically.
* **`index.css`**: Defines fonts (Outfit & JetBrains Mono), cyberpunk grid backgrounds, and custom neon glow utility classes.

### 2. Backend Layer (FastAPI)
* **`main.py`**:
  * Loads the trained machine learning model inside an `@asynccontextmanager` startup lifecycle.
  * Launches an asynchronous background loop task (`weather_simulator_loop`) running every 8 seconds to regenerate weather profiles and evaluate risks.
  * Directs endpoints for predicting the grid, searching coordinates, switching simulator anomaly modes, and updating Twilio setups.
* **`alerts.py`**: Handles alert analysis, identifies the dominant risk factor (temperature, low humidity, or wind speed), formats notifications, and communicates with Twilio.
* **`settings.json`**: Stores persistent user configurations like API keys and contact numbers.

### 3. AI Core (Machine Learning)
* **`forest+fires/`**: Contains the physical dataset (`forestfires.csv`) of Monchique (Montezinho Natural Park), Portugal, containing features like FFMC, DMC, DC, ISI, temperature, relative humidity, wind speed, and rain.
* **`train_model.py`**:
  * Reads the UCI-like schema data and maps spatial grid inputs.
  * Trains an **XGBoost Classifier** using features `['latitude', 'longitude', 'month', 'temperature', 'relative_humidity', 'wind_speed', 'precipitation_7days']` to predict binary fire ignition (`area > 0`).
  * Saves the serialization output to `fire_model.pkl` in the backend.

---

## 🧮 Predictive Engines & Algorithms

The system computes risk scores via a dual approach. If `fire_model.pkl` is loaded, it serves as a reference classifier, while a primary **Predictive Threshold Engine** performs linear weighting of extreme conditions:

### Mathematical Risk Index Formula
The index models the risk weight linearly between nominal safe conditions and extreme conditions, suppressed by current rainfall rates:

$$Risk = \Big( 0.4 \cdot T_{\text{factor}} + 0.4 \cdot RH_{\text{factor}} + 0.2 \cdot W_{\text{factor}} \Big) \cdot P_{\text{suppression}}$$

Where:
* **Temperature Factor ($T_{\text{factor}}$)**: Scales linearly from $15^\circ\text{C}$ (safe) to $40^\circ\text{C}$ (extreme):
  $$T_{\text{factor}} = \max\left(0, \min\left(1, \frac{\text{Temperature} - 15}{25}\right)\right)$$
* **Relative Humidity Factor ($RH_{\text{factor}}$)**: Scales linearly from $70\%$ (safe) down to $15\%$ (extreme dry):
  $$RH_{\text{factor}} = \max\left(0, \min\left(1, \frac{70 - \text{Humidity}}{55}\right)\right)$$
* **Wind Factor ($W_{\text{factor}}$)**: Computes effective wind velocity including gusts (weighted at $50\%$), scaling from $2\text{ m/s}$ (safe) to $15\text{ m/s}$ (extreme):
  $$\text{Effective Wind} = \text{Wind Speed} + 0.5 \cdot \text{Wind Gust}$$
  $$W_{\text{factor}} = \max\left(0, \min\left(1, \frac{\text{Effective Wind} - 2}{13}\right)\right)$$
* **Precipitation Suppression ($P_{\text{suppression}}$)**: Suppresses fire potential, reaching total safety at $2.0\text{ mm/hour}$ of rain:
  $$P_{\text{suppression}} = \max\left(0, \min\left(1, 1 - \frac{\text{Precipitation Rate}}{2.0}\right)\right)$$

### Dominant Risk Factor Resolver
When an alert is triggered (Risk $> 90\%$), the backend determines which parameter deviates most from nominal standards by evaluating:
* **Temperature Weight**: $\frac{T - 15}{25}$
* **Humidity Weight**: $\frac{70 - RH}{55}$
* **Wind Weight**: $\frac{\text{Effective Wind} - 2}{13}$

The highest value dictates the message dispatched via SMS, for example:
> `"There is a chance of 93.5% forest fire prediction due to extreme temperature of 38.2°C in Grid Area (12.5000, 77.5000)."`

---

## ⚡ Background Loops & Telemetry Feeds

To ensure dynamic updates, the backend manages an asynchronous execution process:

```
[FastAPI Startup]
       │
       ▼
┌──────────────────────────────┐
│  Start weather_simulator     │ ◄─── Refresh Loop (Every 8 seconds)
│  background loop task        │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ Generate 121 coordinate cells│
│ (Apply dynamic moving anomaly│
│ if anomaly_mode is active)   │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ Calculate risk for each cell │
│ utilizing Threshold Engine   │
└──────────────┬───────────────┘
               │
               ▼
   🔥 Are any Risk Scores > 90%?
         /           \
       YES            NO
       /                \
┌────────────────┐     ┌──────────────┐
│ Dispatched via │     │ Grid nominal │
│ Twilio SMS     │     │ status logged│
│ (Anti-spam 120s│     └──────────────┘
│ cooldown filter│
└────────────────┘
```

---

## 🛠️ Installation & Setup

### Prerequisites
* Python 3.9+
* Node.js 16+
* Twilio Account (for SMS dispatch)

### 1. Backend Setup
1. Navigate to the backend directory:
   ```bash
   cd backend
   ```
2. Create and activate a virtual environment:
   ```bash
   python -m venv venv
   # On Windows (PowerShell)
   .\venv\Scripts\Activate.ps1
   # On macOS/Linux
   source venv/bin/activate
   ```
3. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```
4. Verify or update `settings.json` configuration details.
5. Start the FastAPI development server:
   ```bash
   python main.py
   ```
   *The server runs locally at `http://127.0.0.1:8000` with interactive Swagger docs at `http://127.0.0.1:8000/docs`.*

### 2. Frontend Setup
1. Navigate to the frontend directory:
   ```bash
   cd ../frontend
   ```
2. Install npm dependencies:
   ```bash
   npm install
   ```
3. Start the Vite React development server:
   ```bash
   npm run dev
   ```
   *Open `http://localhost:5173` in your browser.*

---

## 🧪 Model Training Pipeline (Optional)

If you wish to retrain the underlying XGBoost model:
1. Navigate to the root folder:
   ```bash
   cd ../ai_core
   ```
2. Run the training script:
   ```bash
   python train_model.py
   ```
   *This trains an XGBoost classifier with stratified splits, prints metrics (including ROC AUC score), and exports a serialized `fire_model.pkl` file into the `ai_core` directory.*
