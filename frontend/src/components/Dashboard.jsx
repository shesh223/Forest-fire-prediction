import React, { useState, useEffect } from 'react';
import { 
  Flame, 
  Thermometer, 
  Wind, 
  ShieldAlert, 
  Activity, 
  Wifi, 
  WifiOff, 
  Database,
  Sliders,
  Search
} from 'lucide-react';
import FireMap from './FireMap';
import AlertPanel from './AlertPanel';

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://127.0.0.1:8000';

export default function Dashboard() {
  const [gridData, setGridData] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [anomalyMode, setAnomalyMode] = useState(false);
  const [userLocation, setUserLocation] = useState(null);
  const [userWeather, setUserWeather] = useState(null);
  const [focusedCoordinate, setFocusedCoordinate] = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingUserWeather, setLoadingUserWeather] = useState(false);
  const [selectedCell, setSelectedCell] = useState(null);

  // Place Search State
  const [searchQuery, setSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState([]);
  const [searchedPlace, setSearchedPlace] = useState(null);
  const [searchedPlaceWeather, setSearchedPlaceWeather] = useState(null);
  const [loadingSearch, setLoadingSearch] = useState(false);
  const [loadingSearchedPlaceWeather, setLoadingSearchedPlaceWeather] = useState(false);

  const [stats, setStats] = useState({
    maxRisk: 0,
    avgTemp: 0,
    criticalCount: 0,
    avgWind: 0
  });

  const hasHighRiskZones = gridData.some(cell => cell.risk_score >= 0.40);

  // Nominatim Geocoding API Search fetch
  const executeSearch = async (e) => {
    if (e) e.preventDefault();
    if (!searchQuery.trim()) return;
    setLoadingSearch(true);
    setSearchResults([]);
    try {
      const response = await fetch(
        `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(searchQuery)}&limit=5`,
        {
          headers: {
            'User-Agent': 'Ignis-Wildfire-Dashboard/2.0'
          }
        }
      );
      if (response.ok) {
        const data = await response.json();
        setSearchResults(data);
      }
    } catch (err) {
      console.error("Geocoding fetch failed: ", err);
    } finally {
      setLoadingSearch(false);
    }
  };

  const selectPlace = async (place) => {
    const lat = parseFloat(place.lat);
    const lon = parseFloat(place.lon);
    
    setSearchedPlace({
      latitude: lat,
      longitude: lon,
      displayName: place.display_name
    });
    setSearchResults([]);
    setSearchQuery('');
    setFocusedCoordinate([lat, lon]);

    // Fetch live weather and predict fire risk index for searched location
    setLoadingSearchedPlaceWeather(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/weather?lat=${lat}&lon=${lon}`);
      if (response.ok) {
        const data = await response.json();
        setSearchedPlaceWeather(data);
      }
    } catch (err) {
      console.error("Failed to load weather for searched position: ", err);
    } finally {
      setLoadingSearchedPlaceWeather(false);
    }
  };

  const clearSearch = () => {
    setSearchedPlace(null);
    setSearchedPlaceWeather(null);
    setFocusedCoordinate(null);
  };

  const getUserCoordinates = () => {
    if (navigator.geolocation) {
      navigator.geolocation.getCurrentPosition(
        (position) => {
          const lat = position.coords.latitude;
          const lon = position.coords.longitude;
          setUserLocation([lat, lon]);
          fetchUserLocationWeather(lat, lon);
        },
        (error) => {
          console.error("Error obtaining geolocation: ", error);
          const fallbackLat = 12.9716;
          const fallbackLon = 77.5946;
          setUserLocation([fallbackLat, fallbackLon]);
          fetchUserLocationWeather(fallbackLat, fallbackLon);
        }
      );
    } else {
      const fallbackLat = 12.9716;
      const fallbackLon = 77.5946;
      setUserLocation([fallbackLat, fallbackLon]);
      fetchUserLocationWeather(fallbackLat, fallbackLon);
    }
  };

  const fetchUserLocationWeather = async (lat, lon) => {
    setLoadingUserWeather(true);
    try {
      const response = await fetch(`${API_BASE_URL}/api/weather?lat=${lat}&lon=${lon}`);
      if (response.ok) {
        const data = await response.json();
        setUserWeather(data);
      }
    } catch (e) {
      console.error("Failed to fetch user weather parameters: ", e);
    } finally {
      setLoadingUserWeather(false);
    }
  };

  const toggleAnomalyMode = async () => {
    const nextState = !anomalyMode;
    try {
      const response = await fetch(`${API_BASE_URL}/api/anomaly-mode`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ anomaly_mode: nextState })
      });
      if (response.ok) {
        setAnomalyMode(nextState);
        fetchData(true);
      }
    } catch (e) {
      console.error("Error setting anomaly mode: ", e);
    }
  };

  const fetchData = async (forceRefresh = false) => {
    try {
      const anomalyResponse = await fetch(`${API_BASE_URL}/api/anomaly-mode`);
      if (anomalyResponse.ok) {
        const anomalyJson = await anomalyResponse.json();
        setAnomalyMode(anomalyJson.anomaly_mode);
      }

      const gridResponse = await fetch(`${API_BASE_URL}/api/predict-grid`);
      if (!gridResponse.ok) throw new Error('API server grid error');
      const gridJson = await gridResponse.json();
      setGridData(gridJson);

      const alertsResponse = await fetch(`${API_BASE_URL}/api/alerts`);
      if (alertsResponse.ok) {
        const alertsJson = await alertsResponse.json();
        setAlerts(alertsJson);
      }

      if (gridJson.length > 0) {
        let maxR = 0;
        let maxRiskCell = null;
        let sumTemp = 0;
        let critC = 0;
        let sumWind = 0;

        gridJson.forEach(cell => {
          if (cell.risk_score > maxR) {
            maxR = cell.risk_score;
            maxRiskCell = cell;
          }
          if (cell.risk_score >= 0.40) critC++;
          sumTemp += cell.temperature;
          sumWind += cell.wind_speed;
        });

        setStats({
          maxRisk: maxR,
          avgTemp: sumTemp / gridJson.length,
          criticalCount: critC,
          avgWind: sumWind / gridJson.length
        });

        if (maxR >= 0.40 && maxRiskCell) {
          if (!focusedCoordinate || forceRefresh) {
            setFocusedCoordinate([maxRiskCell.latitude, maxRiskCell.longitude]);
          }
        }
      }

      setIsConnected(true);
    } catch (error) {
      console.error("Poller connection error: ", error);
      setIsConnected(false);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
    getUserCoordinates();

    const interval = setInterval(() => {
      fetchData();
    }, 5000);

    return () => clearInterval(interval);
  }, []);

  return (
    <div className="min-h-screen bg-[#0D0D11] text-zinc-100 cyber-bg-grid flex flex-col p-4 md:p-6 lg:p-8 space-y-6">
      
      {/* HEADER HUD */}
      <header className="flex flex-col md:flex-row justify-between items-start md:items-center bg-[#16161F] p-4 rounded-xl border border-[rgba(157,78,221,0.15)] shadow-lg space-y-4 md:space-y-0">
        <div className="flex items-center gap-3">
          <div className={`p-2.5 rounded-lg border shadow-lg transition-all duration-500 ${
            hasHighRiskZones 
              ? 'bg-red-500/10 border-[#FF2A00]/50 shadow-[0_0_15px_rgba(255,42,0,0.2)] animate-pulse'
              : 'bg-emerald-500/10 border-emerald-500/30'
          }`}>
            <Flame className={`w-8 h-8 ${hasHighRiskZones ? 'text-[#FF2A00]' : 'text-emerald-400'}`} />
          </div>
          <div>
            <h1 className="text-xl md:text-2xl font-bold tracking-tight text-zinc-100 font-mono flex items-center gap-2">
              IGNIS <span className={`text-[10px] px-2 py-0.5 rounded border uppercase tracking-widest font-sans font-normal ${
                hasHighRiskZones 
                  ? 'bg-red-950/20 border-[#FF2A00]/40 text-[#FF2A00]' 
                  : 'bg-emerald-950/20 border-emerald-500/40 text-emerald-400'
              }`}>
                {hasHighRiskZones ? 'Threat Alert Core' : 'Nominal Safe Core'}
              </span>
            </h1>
            <p className="text-xs text-zinc-400 font-sans mt-0.5">
              Geospatial Forest Fire Risk Prediction & Live Telemetry Engine
            </p>
          </div>
        </div>

        {/* Place search bar */}
        <div className="relative w-full md:w-80">
          <form onSubmit={executeSearch} className="flex gap-2 w-full">
            <div className="relative flex-1">
              <input
                type="text"
                placeholder="Search geographical places..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="bg-[#0F0F16] border border-zinc-800 focus:border-[#9D4EDD] focus:ring-1 focus:ring-[#9D4EDD] rounded-lg pl-8 pr-3 py-1.5 text-xs text-zinc-100 placeholder-zinc-500 font-mono w-full outline-none transition-all"
              />
              <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-2.5 top-2.5" />
            </div>
            <button
              type="submit"
              className="bg-[#9D4EDD]/15 border border-[#9D4EDD]/35 hover:bg-[#9D4EDD]/25 text-[#9D4EDD] px-3 py-1.5 rounded-lg text-xs font-mono transition-all cursor-pointer font-bold"
            >
              {loadingSearch ? '...' : 'Search'}
            </button>
          </form>
          
          {/* Results list */}
          {searchResults.length > 0 && (
            <div className="absolute left-0 right-0 mt-2 bg-[#16161F]/95 border border-[rgba(157,78,221,0.35)] rounded-lg shadow-2xl z-[1000] overflow-hidden max-h-60 overflow-y-auto backdrop-blur-md">
              {searchResults.map((result) => (
                <div
                  key={result.place_id}
                  onClick={() => selectPlace(result)}
                  className="px-3 py-2 text-[10px] text-zinc-300 font-mono border-b border-zinc-850 hover:bg-[#9D4EDD]/15 hover:text-zinc-100 cursor-pointer transition-colors truncate"
                  title={result.display_name}
                >
                  {result.display_name}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Anomaly control & Server connection */}
        <div className="flex flex-wrap items-center gap-4 text-xs font-mono">
          <button 
            onClick={toggleAnomalyMode}
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border cursor-pointer select-none transition-all duration-300 ${
              anomalyMode
                ? 'bg-red-950/40 border-red-500/40 text-red-300 hover:bg-red-950/60 shadow-[0_0_10px_rgba(239,68,68,0.1)]'
                : 'bg-zinc-900 border-zinc-700 text-zinc-400 hover:border-[#9D4EDD]/40'
            }`}
          >
            <Sliders className={`w-3.5 h-3.5 ${anomalyMode ? 'text-red-400 animate-spin' : ''}`} />
            <span>ANOMALY SIMULATOR:</span>
            <span className={`font-bold ${anomalyMode ? 'text-red-500' : 'text-zinc-500'}`}>
              {anomalyMode ? 'ACTIVE' : 'OFF'}
            </span>
          </button>

          <div className="flex items-center gap-2 bg-[#0F0F16] border border-zinc-800 px-3 py-1.5 rounded-lg">
            <Database className="w-3.5 h-3.5 text-[#9D4EDD]" />
            <span className="text-zinc-400">MONITOR GRID:</span>
            <span className="text-zinc-200">10-15°N, 75-80°E</span>
          </div>

          <div className={`flex items-center gap-2 px-3 py-1.5 rounded-lg border ${
            isConnected 
              ? 'bg-emerald-950/20 border-emerald-500/30 text-emerald-400' 
              : 'bg-red-950/20 border-red-500/30 text-red-400 animate-pulse'
          }`}>
            {isConnected ? (
              <>
                <Wifi className="w-4 h-4" />
                <span>TELEMETRY ACTIVE</span>
              </>
            ) : (
              <>
                <WifiOff className="w-4 h-4" />
                <span>LINK LOSS</span>
              </>
            )}
          </div>
        </div>
      </header>

      {/* KPI TILE PANELS */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="cyber-panel p-4 rounded-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">Max Ignition Risk</span>
            <h2 className={`text-2xl font-bold font-mono ${stats.maxRisk >= 0.80 ? 'text-[#FF2A00] glow-orange' : 'text-zinc-100'}`}>
              {(stats.maxRisk * 100).toFixed(1)}%
            </h2>
          </div>
          <div className="bg-[#FF2A00]/10 p-2 rounded-lg border border-[#FF2A00]/20">
            <Flame className="w-6 h-6 text-[#FF2A00]" />
          </div>
        </div>

        <div className="cyber-panel p-4 rounded-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">At-Risk Grid Cells</span>
            <h2 className="text-2xl font-bold font-mono text-zinc-100">
              {stats.criticalCount} <span className="text-xs text-zinc-500 font-normal">/ {gridData.length}</span>
            </h2>
          </div>
          <div className="bg-[#FFB703]/10 p-2 rounded-lg border border-[#FFB703]/20">
            <ShieldAlert className="w-6 h-6 text-[#FFB703]" />
          </div>
        </div>

        <div className="cyber-panel p-4 rounded-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">Avg Temp (Grid)</span>
            <h2 className="text-2xl font-bold font-mono text-zinc-100">
              {stats.avgTemp.toFixed(1)}°C
            </h2>
          </div>
          <div className="bg-[#9D4EDD]/10 p-2 rounded-lg border border-[#9D4EDD]/20">
            <Thermometer className="w-6 h-6 text-[#9D4EDD]" />
          </div>
        </div>

        <div className="cyber-panel p-4 rounded-xl flex items-center justify-between">
          <div className="space-y-1">
            <span className="text-xs font-mono uppercase tracking-wider text-zinc-400">Avg Wind Speed</span>
            <h2 className="text-2xl font-bold font-mono text-zinc-100">
              {stats.avgWind.toFixed(1)} m/s
            </h2>
          </div>
          <div className="bg-sky-500/10 p-2 rounded-lg border border-sky-500/20">
            <Wind className="w-6 h-6 text-sky-400" />
          </div>
        </div>
      </section>

      {/* SPLIT PANEL GRID */}
      <main className="flex-1 grid grid-cols-1 lg:grid-cols-10 gap-6 min-h-[550px]">
        
        {/* Left Side (Map panel) - Span 6 */}
        <div className="lg:col-span-6 flex flex-col h-[500px] lg:h-auto">
          {loading ? (
            <div className="flex-1 cyber-panel rounded-xl flex flex-col items-center justify-center space-y-4">
              <Activity className="w-12 h-12 text-[#9D4EDD] animate-spin" />
              <p className="font-mono text-xs text-zinc-400 uppercase tracking-widest animate-pulse">
                Syncing Geospatial Core...
              </p>
            </div>
          ) : (
            <FireMap 
              gridData={gridData} 
              focusedCoordinate={focusedCoordinate}
              setFocusedCoordinate={setFocusedCoordinate}
              hasHighRiskZones={hasHighRiskZones}
              userLocation={userLocation}
              userWeather={userWeather}
              selectedCell={selectedCell}
              setSelectedCell={setSelectedCell}
              searchedPlace={searchedPlace}
              searchedPlaceWeather={searchedPlaceWeather}
            />
          )}
        </div>

        {/* Right Side (Analytics & Alerts list) - Span 4 */}
        <div className="lg:col-span-4 flex flex-col h-[500px] lg:h-auto">
          <AlertPanel 
            alerts={alerts}
            gridData={gridData}
            focusedCoordinate={focusedCoordinate}
            setFocusedCoordinate={setFocusedCoordinate}
            hasHighRiskZones={hasHighRiskZones}
            userLocation={userLocation}
            userWeather={userWeather}
            loadingUserWeather={loadingUserWeather}
            refreshUserWeather={getUserCoordinates}
            selectedCell={selectedCell}
            setSelectedCell={setSelectedCell}
            searchedPlace={searchedPlace}
            searchedPlaceWeather={searchedPlaceWeather}
            loadingSearchedPlaceWeather={loadingSearchedPlaceWeather}
            clearSearch={clearSearch}
          />
        </div>
      </main>

      {/* FOOTER */}
      <footer className="bg-[#12121A] border border-[rgba(157,78,221,0.1)] rounded-lg p-3 text-center text-[10px] text-zinc-500 font-mono flex flex-col sm:flex-row justify-between items-center gap-2">
        <span className="flex items-center gap-1.5">
          <span className={`w-2 h-2 rounded-full ${isConnected ? 'bg-emerald-500 animate-ping' : 'bg-red-500'}`}></span>
          {searchedPlace
            ? `DISPLAYING SEARCH POSITION: ${searchedPlace.displayName}`
            : hasHighRiskZones 
              ? 'HIGH THREAT WEATHER SHIFT DETECTED IN SIMULATOR - RED ALERT METRICS ENGAGED'
              : 'CLIMATE CONDITIONS NOMINAL - USER COORDINATE GPS GEOTRACKER ONLINE'}
        </span>
        <span>LAST GRID COMPUTE: {new Date().toLocaleTimeString()}</span>
      </footer>
    </div>
  );
}
