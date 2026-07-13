import os
import pickle
import numpy as np
import pandas as pd
import xgboost as xgb
from sklearn.model_selection import train_test_split
from sklearn.metrics import classification_report, roc_auc_score

# Define mapping helper functions
MONTH_MAP = {
    'jan': 1, 'feb': 2, 'mar': 3, 'apr': 4, 'may': 5, 'jun': 6,
    'jul': 7, 'aug': 8, 'sep': 9, 'oct': 10, 'nov': 11, 'dec': 12
}

def generate_synthetic_uci_data(n_samples=2000, random_seed=42):
    """
    Generates synthetic data matching the UCI Forest Fires dataset schema:
    X, Y, month, day, FFMC, DMC, DC, ISI, temp, RH, wind, rain, area
    """
    np.random.seed(random_seed)
    
    # Coordinates inside Montezinho park (X: 1-9, Y: 2-9)
    X = np.random.randint(1, 10, size=n_samples)
    Y = np.random.randint(2, 10, size=n_samples)
    
    # Months and days
    months = np.random.choice(list(MONTH_MAP.keys()), size=n_samples, p=[
        0.05, 0.05, 0.10, 0.05, 0.05, 0.05, 0.10, 0.25, 0.20, 0.05, 0.03, 0.02
    ])
    days = np.random.choice(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'], size=n_samples)
    
    # Weather indices
    FFMC = np.random.uniform(50.0, 96.0, size=n_samples)
    DMC = np.random.uniform(5.0, 290.0, size=n_samples)
    DC = np.random.uniform(10.0, 860.0, size=n_samples)
    ISI = np.random.uniform(0.0, 20.0, size=n_samples)
    
    # Weather measurements
    temp = np.random.uniform(2.0, 35.0, size=n_samples)
    RH = np.random.uniform(15.0, 100.0, size=n_samples)
    wind = np.random.uniform(0.5, 9.5, size=n_samples)
    rain = np.random.choice([0.0, 0.1, 0.5, 1.0, 5.0], size=n_samples, p=[0.95, 0.02, 0.01, 0.01, 0.01])
    
    # Fire burned area (area > 0 means a fire occurred)
    # Fire probability should correlate with high temp, low RH, high FFMC, wind
    fire_prob = 1.0 / (1.0 + np.exp(-(
        - 3.0
        + 0.15 * temp 
        - 0.03 * RH 
        + 0.05 * FFMC 
        + 0.1 * wind 
        - 1.5 * (rain > 0).astype(float)
    )))
    
    fire_occurred = np.random.rand(n_samples) < fire_prob
    # Assign burned area. If no fire, area = 0. Else, log-normal distribution.
    area = np.where(fire_occurred, np.random.lognormal(mean=1.5, sigma=1.0, size=n_samples), 0.0)
    
    df = pd.DataFrame({
        'X': X,
        'Y': Y,
        'month': months,
        'day': days,
        'FFMC': FFMC,
        'DMC': DMC,
        'DC': DC,
        'ISI': ISI,
        'temp': temp,
        'RH': RH,
        'wind': wind,
        'rain': rain,
        'area': area
    })
    
    return df

def preprocess_and_map_features(df):
    """
    Transforms the raw UCI dataset into the target feature schema:
    [latitude, longitude, month, temperature, relative_humidity, wind_speed, precipitation_7days]
    """
    processed = pd.DataFrame()
    
    # Map X (1 to 9) to Longitude [75.0, 80.0]
    # Longitude = 75.0 + (X - 1) * (5.0 / 8.0)
    processed['longitude'] = 75.0 + (df['X'] - 1) * (5.0 / 8.0)
    
    # Map Y (2 to 9) to Latitude [10.0, 15.0]
    # Latitude = 10.0 + (Y - 2) * (5.0 / 7.0)
    processed['latitude'] = 10.0 + (df['Y'] - 2) * (5.0 / 7.0)
    
    # Map month string to numeric 1-12
    processed['month'] = df['month'].map(MONTH_MAP).fillna(6).astype(int)
    
    # Map weather features directly
    processed['temperature'] = df['temp']
    processed['relative_humidity'] = df['RH']
    processed['wind_speed'] = df['wind']
    processed['precipitation_7days'] = df['rain']
    
    # Binary Target: 1 if area > 0 (ignition), else 0
    processed['fire_ignition'] = (df['area'] > 0).astype(int)
    
    return processed

def main():
    print("Generating synthetic UCI-like data...")
    df_raw = generate_synthetic_uci_data(n_samples=5000, random_seed=42)
    
    print("Processing features to grid coordinate coordinates...")
    df_processed = preprocess_and_map_features(df_raw)
    
    # Define features and target
    feature_cols = [
        'latitude', 'longitude', 'month', 'temperature', 
        'relative_humidity', 'wind_speed', 'precipitation_7days'
    ]
    X = df_processed[feature_cols]
    y = df_processed['fire_ignition']
    
    print(f"Features: {feature_cols}")
    print(f"Target distribution:\n{y.value_counts(normalize=True)}")
    
    # Train-test split
    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.2, random_state=42, stratify=y
    )
    
    # Train XGBoost Classifier
    print("Training XGBoost Classifier...")
    model = xgb.XGBClassifier(
        n_estimators=100,
        max_depth=5,
        learning_rate=0.1,
        subsample=0.8,
        colsample_bytree=0.8,
        use_label_encoder=False,
        eval_metric='logloss',
        random_state=42
    )
    
    model.fit(X_train, y_train)
    
    # Evaluate
    y_pred = model.predict(X_test)
    y_pred_prob = model.predict_proba(X_test)[:, 1]
    
    print("\n--- Model Evaluation ---")
    print(f"ROC AUC Score: {roc_auc_score(y_test, y_pred_prob):.4f}")
    print("\nClassification Report:")
    print(classification_report(y_test, y_pred))
    
    # Save the model
    os.makedirs('ai_core', exist_ok=True)
    model_path = os.path.join('ai_core', 'fire_model.pkl')
    print(f"Saving trained model to {model_path}...")
    with open(model_path, 'wb') as f:
        pickle.dump(model, f)
        
    print("Model training pipeline completed successfully!")

if __name__ == "__main__":
    main()
