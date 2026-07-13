import React, { useState } from 'react';
import { 
  AlertTriangle, 
  Smartphone, 
  Compass, 
  Thermometer, 
  Wind, 
  Droplets, 
  CloudRain,
  Activity,
  Sun,
  ShieldCheck,
  RefreshCw,
  ChevronDown,
  ChevronUp,
  MapPin,
  X
} from 'lucide-react';

export default function AlertPanel({ 
  alerts, 
  gridData,
  focusedCoordinate, 
  setFocusedCoordinate, 
  hasHighRiskZones,
  userLocation,
  userWeather,
  loadingUserWeather,
  refreshUserWeather,
  selectedCell,
  setSelectedCell,
  searchedPlace,
  searchedPlaceWeather,
  loadingSearchedPlaceWeather,
  clearSearch
}) {
  const [expandedCellId, setExpandedCellId] = useState(null);

  // Filter grid areas with moderate or high risk
  const atRiskAreas = gridData
    .filter(cell => cell.risk_score >= 0.40)
    .sort((a, b) => b.risk_score - a.risk_score);

  const handleAreaClick = (cell) => {
    const cellId = `${cell.latitude}-${cell.longitude}`;
    if (expandedCellId === cellId) {
      setExpandedCellId(null);
      setSelectedCell(null);
    } else {
      setExpandedCellId(cellId);
      setSelectedCell(cell);
      setFocusedCoordinate([cell.latitude, cell.longitude]);
    }
  };

  // Dynamically resolve weather descriptor based on metrics
  const getWeatherDescriptor = (weather) => {
    if (!weather) return "Unknown";
    const { temperature, relative_humidity, precipitation_rate, wind_speed } = weather;
    if (precipitation_rate > 1.0) return "Heavy Rain / High Wetness";
    if (precipitation_rate > 0.1) return "Light Showers";
    if (temperature > 30 && relative_humidity < 30) return "Extreme Heat / Arid Conditions";
    if (temperature > 25 && relative_humidity < 40) return "Warm / Dry Air Mass";
    if (wind_speed > 10) return "High Gales / Clear Skies";
    return "Nominal Calm Conditions";
  };

  // 1. SEARCHED VIEW: Render if searchedPlace is active
  if (searchedPlace) {
    return (
      <div className="flex flex-col h-full cyber-panel rounded-xl overflow-hidden border border-[rgba(157,78,221,0.3)] bg-[#16161F]/90">
        <div className="bg-[#12121A] px-4 py-3 border-b border-[rgba(157,78,221,0.2)] flex justify-between items-center">
          <div className="flex items-center gap-2">
            <MapPin className="w-5 h-5 text-[#9D4EDD] glow-purple animate-pulse" />
            <span className="font-mono font-bold tracking-wider text-sm uppercase text-zinc-100">
              Searched Location Core
            </span>
          </div>
          <button 
            onClick={clearSearch} 
            className="bg-red-950/20 border border-red-500/30 text-red-400 hover:bg-red-950/40 px-2 py-1 rounded text-xs font-mono flex items-center gap-1 cursor-pointer transition-all"
            title="Clear Search and Revert to My GPS Location"
          >
            <X className="w-3.5 h-3.5" />
            <span>Reset</span>
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          <div className="bg-[#181822]/80 border border-zinc-800 rounded-xl p-4 space-y-4">
            <div>
              <h3 className="font-mono font-bold text-xs uppercase tracking-wide text-[#9D4EDD] truncate" title={searchedPlace.displayName}>
                {searchedPlace.displayName.split(',')[0]}
              </h3>
              <p className="text-[9px] text-zinc-400 font-mono mt-0.5 block truncate" title={searchedPlace.displayName}>
                {searchedPlace.displayName}
              </p>
              <p className="text-[10px] text-zinc-500 font-mono mt-1">
                Coordinates: {searchedPlace.latitude.toFixed(4)}°N, {searchedPlace.longitude.toFixed(4)}°E
              </p>
            </div>

            {loadingSearchedPlaceWeather ? (
              <div className="flex flex-col items-center justify-center py-8 space-y-2">
                <Activity className="w-8 h-8 text-[#9D4EDD] animate-spin" />
                <p className="text-[10px] text-zinc-500 font-mono">Resolving atmospheric matrix...</p>
              </div>
            ) : searchedPlaceWeather ? (
              <div className="space-y-4">
                
                {/* Weather description banner */}
                <div className="bg-[#12121A] p-2.5 rounded border border-zinc-800/80 flex items-center justify-between text-xs font-mono">
                  <span className="text-zinc-400">Weather Condition:</span>
                  <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                    {searchedPlaceWeather.precipitation_rate > 0 ? (
                      <CloudRain className="w-3.5 h-3.5 text-sky-400" />
                    ) : (
                      <Sun className="w-3.5 h-3.5 text-amber-400" />
                    )}
                    {getWeatherDescriptor(searchedPlaceWeather)}
                  </span>
                </div>

                {/* Grid metrics list */}
                <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                  
                  {/* Temperature */}
                  <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                    <span className="text-zinc-500 text-[9px] uppercase">Ambient Temperature</span>
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-zinc-100 font-bold text-sm">{searchedPlaceWeather.temperature.toFixed(1)}°C</span>
                      <Thermometer className="w-4 h-4 text-amber-400" />
                    </div>
                  </div>

                  {/* Humidity */}
                  <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                    <span className="text-zinc-500 text-[9px] uppercase">Humidity</span>
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-zinc-100 font-bold text-sm">{searchedPlaceWeather.relative_humidity}%</span>
                      <Droplets className="w-4 h-4 text-sky-400" />
                    </div>
                  </div>

                  {/* Wind Velocity */}
                  <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                    <span className="text-zinc-500 text-[9px] uppercase">Wind Velocity</span>
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-zinc-100 font-bold text-sm">{searchedPlaceWeather.wind_speed.toFixed(1)} m/s</span>
                      <Wind className="w-4 h-4 text-teal-400" />
                    </div>
                  </div>

                  {/* Precipitation Rate */}
                  <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                    <span className="text-zinc-500 text-[9px] uppercase">Precipitation Rate</span>
                    <div className="flex items-center justify-between mt-0.5">
                      <span className="text-zinc-100 font-bold text-sm">{searchedPlaceWeather.precipitation_rate.toFixed(2)} mm/h</span>
                      <CloudRain className="w-4 h-4 text-sky-300" />
                    </div>
                  </div>
                </div>

                {/* Calculated risk index */}
                <div className={`border rounded p-2.5 text-xs font-mono flex items-center justify-between ${
                  searchedPlaceWeather.risk_score > 0.80 ? 'border-red-500/30 bg-red-950/20 text-[#FF2A00]' :
                  searchedPlaceWeather.risk_score >= 0.40 ? 'border-[#FFB703]/30 bg-[#FFB703]/10 text-[#FFB703]' :
                  'border-emerald-500/20 bg-emerald-950/20 text-emerald-400'
                }`}>
                  <span>Forest Fire Risk Index:</span>
                  <span className="font-bold text-sm">
                    {(searchedPlaceWeather.risk_score * 100).toFixed(1)}%
                  </span>
                </div>

              </div>
            ) : (
              <p className="text-[10px] text-zinc-500 text-center italic py-4">Waiting for geolocation metrics...</p>
            )}
          </div>

          {/* Searched Location telemetry log */}
          <div className="bg-[#12121A] border border-zinc-850 rounded-lg p-3 space-y-2 flex-1 flex flex-col">
            <div className="flex items-center justify-between pb-1.5 border-b border-zinc-850">
              <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-400">Search Telemetry Log</span>
              <span className="w-1.5 h-1.5 rounded-full bg-[#9D4EDD] animate-ping"></span>
            </div>
            <div className="font-mono text-[10px] text-zinc-400 space-y-1.5 overflow-y-auto max-h-[160px]">
              <p className="text-zinc-500">[{new Date().toLocaleTimeString()}] Geocoder search query received.</p>
              <p className="text-zinc-500">[{new Date().toLocaleTimeString()}] Target Coordinates locked: ({searchedPlace.latitude.toFixed(2)}, {searchedPlace.longitude.toFixed(2)})</p>
              {searchedPlaceWeather && (
                <>
                  <p className="text-[#9D4EDD]">&gt; Ingesting weather metrics from {searchedPlaceWeather.source}.</p>
                  <p className={`font-semibold ${searchedPlaceWeather.risk_score >= 0.40 ? 'text-[#FFB703]' : 'text-emerald-400'}`}>
                    &gt; Target area calculated risk level: {(searchedPlaceWeather.risk_score * 100).toFixed(1)}%
                  </p>
                </>
              )}
            </div>
          </div>
        </div>
      </div>
    );
  }

  // 2. THREAT VIEW: Render if high-risk zones exist in nominal mode
  if (hasHighRiskZones) {
    return (
      <div className="flex flex-col h-full cyber-panel rounded-xl overflow-hidden border border-[rgba(157,78,221,0.2)] bg-[#16161F]/90">
        <div className="bg-[#12121A] px-4 py-3 border-b border-[rgba(157,78,221,0.2)] flex justify-between items-center">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-5 h-5 text-[#FF2A00] glow-orange animate-pulse" />
            <span className="font-mono font-bold tracking-wider text-sm uppercase text-zinc-100">
              Threat Risk Analysis
            </span>
          </div>
          <div className="bg-[#FF2A00]/15 border border-[#FF2A00]/45 text-[#FF2A00] px-2.5 py-0.5 rounded text-xs font-mono font-bold animate-pulse">
            {atRiskAreas.length} At-Risk Areas
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {atRiskAreas.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-full text-zinc-500 font-mono text-xs text-center p-6 space-y-2">
              <ShieldCheck className="w-8 h-8 text-emerald-400" />
              <p className="font-semibold text-zinc-300">All Grid Coordinates Nominal</p>
              <p className="text-[10px] text-zinc-500">Wait for telemetry update...</p>
            </div>
          ) : (
            atRiskAreas.map((cell, index) => {
              const cellId = `${cell.latitude}-${cell.longitude}`;
              const isExpanded = expandedCellId === cellId;
              
              const windStatus = cell.wind_speed > 8 ? "Severe Gale Winds" : cell.wind_speed > 5 ? "Moderate Wind Drafts" : "Calm Currents";
              const humidityStatus = cell.relative_humidity < 20 ? "Critical Desiccation" : cell.relative_humidity < 40 ? "Extreme Dryness Drop-off" : "Moderate Humidity";
              const tempStatus = cell.temperature > 32 ? "Extreme Hyperthermia Risk" : cell.temperature > 26 ? "Significant Thermal Elevation" : "Normal Warmth";

              return (
                <div
                  key={cellId}
                  className={`rounded-lg border transition-all duration-300 ${
                    isExpanded
                      ? 'bg-[#FF2A00]/10 border-[#FF2A00] shadow-[0_0_15px_rgba(255,42,0,0.1)]'
                      : 'bg-[#181822]/80 border-zinc-800 hover:border-[#FF2A00]/40 hover:bg-[#1E1E2C]/90'
                  }`}
                >
                  <div 
                    onClick={() => handleAreaClick(cell)}
                    className="cursor-pointer p-3 flex justify-between items-center select-none"
                  >
                    <div className="flex flex-col">
                      <span className="text-[10px] font-mono text-[#FFB703] uppercase font-bold tracking-wider">
                        ZONE {index + 1} ({cell.latitude.toFixed(1)}°N, {cell.longitude.toFixed(1)}°E)
                      </span>
                      <span className="text-xs font-mono text-zinc-300 mt-0.5">
                        Potential Risk: <span className="text-[#FF2A00] font-bold">{(cell.risk_score * 100).toFixed(1)}%</span>
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className={`w-2 h-2 rounded-full ${cell.risk_score > 0.80 ? 'bg-[#FF2A00] animate-ping' : 'bg-[#FFB703]'}`}></span>
                      {isExpanded ? <ChevronUp className="w-4 h-4 text-zinc-400" /> : <ChevronDown className="w-4 h-4 text-zinc-400" />}
                    </div>
                  </div>

                  {isExpanded && (
                    <div className="px-3 pb-3 border-t border-zinc-800/80 pt-3 bg-[#0D0D11]/60 space-y-3">
                      <div className="grid grid-cols-2 gap-2 text-[11px] font-mono">
                        
                        <div className="bg-[#12121A] p-2 rounded border border-zinc-800">
                          <span className="text-zinc-500 block text-[9px] uppercase">Fire Probability</span>
                          <span className="text-[#FF2A00] font-bold text-sm">{(cell.risk_score * 100).toFixed(1)}%</span>
                        </div>

                        <div className="bg-[#12121A] p-2 rounded border border-zinc-800">
                          <span className="text-zinc-500 block text-[9px] uppercase">Macro Climate</span>
                          <span className="text-zinc-300 font-semibold truncate block">Anomaly Registered</span>
                        </div>

                        <div className="bg-[#12121A] p-2 rounded border border-zinc-800 col-span-2 flex justify-between items-center">
                          <div className="flex items-center gap-1.5 text-zinc-400">
                            <Thermometer className="w-3.5 h-3.5 text-[#FF2A00]" />
                            <span>Thermal State:</span>
                          </div>
                          <span className="text-zinc-200 text-right font-semibold">
                            {cell.temperature}°C ({tempStatus})
                          </span>
                        </div>

                        <div className="bg-[#12121A] p-2 rounded border border-zinc-800 col-span-2 flex justify-between items-center">
                          <div className="flex items-center gap-1.5 text-zinc-400">
                            <Droplets className="w-3.5 h-3.5 text-sky-400" />
                            <span>Relative Humidity:</span>
                          </div>
                          <span className="text-zinc-200 text-right font-semibold">
                            {cell.relative_humidity}% ({humidityStatus})
                          </span>
                        </div>

                        <div className="bg-[#12121A] p-2 rounded border border-zinc-800 col-span-2 flex justify-between items-center">
                          <div className="flex items-center gap-1.5 text-zinc-400">
                            <Wind className="w-3.5 h-3.5 text-sky-300" />
                            <span>Wind Velocity:</span>
                          </div>
                          <span className="text-zinc-200 text-right font-semibold">
                            {cell.wind_speed} m/s (Gust: {cell.wind_gust} m/s)
                          </span>
                        </div>

                        <div className="bg-[#12121A] p-2 rounded border border-zinc-800 col-span-2 flex justify-between items-center">
                          <div className="flex items-center gap-1.5 text-zinc-400">
                            <CloudRain className="w-3.5 h-3.5 text-[#9D4EDD]" />
                            <span>Precipitation Rate:</span>
                          </div>
                          <span className="text-[#9D4EDD] text-right font-semibold">
                            {cell.precipitation_rate} mm/h (Extremely Dry)
                          </span>
                        </div>
                      </div>

                      {cell.risk_score > 0.90 && (
                        <div className="border border-red-500/20 bg-red-950/20 text-red-400 rounded p-2 text-[10px] font-mono flex items-center justify-between animate-pulse">
                          <div className="flex items-center gap-1.5">
                            <Smartphone className="w-3.5 h-3.5" />
                            <span>RED ALERT SMS DISPATCHED</span>
                          </div>
                          <span className="bg-red-500/20 px-1 rounded font-bold">ACTIVE</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // 3. NOMINAL SAFE VIEW: Render personal tracker report
  return (
    <div className="flex flex-col h-full cyber-panel rounded-xl overflow-hidden border border-[rgba(157,78,221,0.2)] bg-[#16161F]/90">
      <div className="bg-[#12121A] px-4 py-3 border-b border-[rgba(157,78,221,0.2)] flex justify-between items-center">
        <div className="flex items-center gap-2">
          <Compass className="w-5 h-5 text-emerald-400 animate-spin" style={{ animationDuration: '6s' }} />
          <span className="font-mono font-bold tracking-wider text-sm uppercase text-zinc-100">
            Personal Environmental Tracker
          </span>
        </div>
        <button 
          onClick={refreshUserWeather} 
          className="bg-zinc-800 hover:bg-zinc-700 text-zinc-300 p-1.5 rounded cursor-pointer transition-colors"
          title="Refresh Current Coordinates"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loadingUserWeather ? 'animate-spin' : ''}`} />
        </button>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        
        {/* Current Location Environmental Report */}
        <div className="bg-[#181822]/80 border border-zinc-800 rounded-xl p-4 space-y-4">
          <div className="flex justify-between items-start">
            <div>
              <h3 className="font-mono font-bold text-xs uppercase tracking-wide text-[#9D4EDD]">
                Current Location Environmental Report
              </h3>
              <p className="text-[10px] text-zinc-400 font-mono mt-0.5">
                Coordinates: {userLocation ? `${userLocation[0].toFixed(4)}°N, ${userLocation[1].toFixed(4)}°E` : 'Locating GPS...'}
              </p>
            </div>
            <div className="bg-emerald-950/30 border border-emerald-500/40 text-emerald-400 text-[10px] font-mono px-2 py-0.5 rounded font-bold uppercase">
              Safe Area
            </div>
          </div>

          {loadingUserWeather ? (
            <div className="flex flex-col items-center justify-center py-6 space-y-2">
              <Activity className="w-8 h-8 text-[#9D4EDD] animate-spin" />
              <p className="text-[10px] text-zinc-500 font-mono">Ingesting meteorological coordinates...</p>
            </div>
          ) : userWeather ? (
            <div className="space-y-3">
              
              <div className="bg-[#12121A] p-2.5 rounded border border-zinc-800/80 flex items-center justify-between text-xs font-mono">
                <span className="text-zinc-400">Weather Today:</span>
                <span className="font-semibold text-zinc-200 flex items-center gap-1.5">
                  {userWeather.precipitation_rate > 0 ? (
                    <CloudRain className="w-3.5 h-3.5 text-sky-400 animate-bounce" />
                  ) : (
                    <Sun className="w-3.5 h-3.5 text-amber-400 animate-pulse" />
                  )}
                  {getWeatherDescriptor(userWeather)}
                </span>
              </div>

              <div className="grid grid-cols-2 gap-2 text-xs font-mono">
                
                <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                  <span className="text-zinc-500 text-[9px] uppercase">Ambient Temperature</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-zinc-100 font-bold text-sm">{userWeather.temperature.toFixed(1)}°C</span>
                    <Thermometer className="w-4 h-4 text-emerald-400" />
                  </div>
                </div>

                <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                  <span className="text-zinc-500 text-[9px] uppercase">Humidity</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-zinc-100 font-bold text-sm">{userWeather.relative_humidity}%</span>
                    <Droplets className="w-4 h-4 text-sky-400" />
                  </div>
                </div>

                <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                  <span className="text-zinc-500 text-[9px] uppercase">Wind Speed</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-zinc-100 font-bold text-sm">{userWeather.wind_speed.toFixed(1)} m/s</span>
                    <Wind className="w-4 h-4 text-teal-400" />
                  </div>
                </div>

                <div className="bg-[#12121A] p-2 rounded border border-zinc-850 flex flex-col gap-1">
                  <span className="text-zinc-500 text-[9px] uppercase">Precipitation Rate</span>
                  <div className="flex items-center justify-between mt-0.5">
                    <span className="text-zinc-100 font-bold text-sm">{userWeather.precipitation_rate.toFixed(2)} mm/h</span>
                    <CloudRain className="w-4 h-4 text-sky-300" />
                  </div>
                </div>
              </div>

              <div className="border border-emerald-500/20 bg-emerald-950/20 text-emerald-400 rounded p-2.5 text-xs font-mono flex items-center justify-between">
                <span>Local Fire Risk Indicator:</span>
                <span className="font-bold text-emerald-400 text-sm">
                  {(userWeather.risk_score * 100).toFixed(1)}% (Low / Safe)
                </span>
              </div>

            </div>
          ) : (
            <p className="text-[10px] text-zinc-500 text-center italic py-4">Waiting for geolocation metrics...</p>
          )}
        </div>

        {/* System telemetry logs feed */}
        <div className="bg-[#12121A] border border-zinc-850 rounded-lg p-3 space-y-2 flex-1 flex flex-col">
          <div className="flex items-center justify-between pb-1.5 border-b border-zinc-850">
            <span className="text-[9px] font-mono uppercase tracking-wider text-zinc-400">System Telemetry Log</span>
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-ping"></span>
          </div>
          <div className="font-mono text-[10px] text-zinc-400 space-y-1.5 overflow-y-auto max-h-[160px]">
            <p className="text-zinc-500">[{new Date().toLocaleTimeString()}] GPS Tracker initialized.</p>
            <p className="text-zinc-500">[{new Date().toLocaleTimeString()}] Fetching weather metrics for local coordinate.</p>
            {userWeather && (
              <p className="text-[#9D4EDD]">
                &gt; API Response loaded: source={userWeather.source} temp={userWeather.temperature}°C rh={userWeather.relative_humidity}%
              </p>
            )}
            <p className="text-emerald-400">&gt; Status nominal. Bounding grid safe from wildfire potential.</p>
          </div>
        </div>
        
      </div>
    </div>
  );
}
