import React, { useEffect } from 'react';
import { MapContainer, TileLayer, Rectangle, Popup, Marker, Circle, useMap } from 'react-leaflet';
import L from 'leaflet';

// Map View Controller to dynamically adjust the viewport when state shifts
function MapViewUpdater({ center, zoom }) {
  const map = useMap();
  useEffect(() => {
    if (center) {
      map.setView(center, zoom, {
        animate: true,
        duration: 1.2
      });
    }
  }, [center, zoom, map]);
  return null;
}

// Risk Style Calculator
const getRiskStyle = (risk) => {
  if (risk > 0.80) {
    return {
      color: '#FF2A00',
      fillColor: '#FF2A00',
      fillOpacity: 0.65,
      weight: 2,
      dashArray: '3'
    };
  } else if (risk >= 0.40) {
    return {
      color: '#FFB703',
      fillColor: '#FFB703',
      fillOpacity: 0.4,
      weight: 1.5
    };
  } else {
    return {
      color: '#7B2CBF',
      fillColor: '#7B2CBF',
      fillOpacity: 0.15,
      weight: 1
    };
  }
};

// Premium Custom SVG icon for User Location with green ripple effect
const userLocationIcon = L.divIcon({
  className: 'custom-user-marker',
  html: `
    <div class="relative w-8 h-8 flex items-center justify-center">
      <div class="absolute w-8 h-8 rounded-full bg-emerald-500/20 border-2 border-emerald-400 animate-ping"></div>
      <div class="absolute w-4 h-4 rounded-full bg-emerald-500 border border-white shadow-[0_0_10px_rgba(16,185,129,0.8)]"></div>
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

// Premium Custom SVG icon for Searched Location with purple ripple effect
const searchLocationIcon = L.divIcon({
  className: 'custom-search-marker',
  html: `
    <div class="relative w-8 h-8 flex items-center justify-center">
      <div class="absolute w-8 h-8 rounded-full bg-[#9D4EDD]/20 border-2 border-[#9D4EDD] animate-ping"></div>
      <div class="absolute w-4 h-4 rounded-full bg-[#7B2CBF] border border-white shadow-[0_0_10px_rgba(157,78,221,0.8)]"></div>
    </div>
  `,
  iconSize: [32, 32],
  iconAnchor: [16, 16]
});

export default function FireMap({ 
  gridData, 
  focusedCoordinate, 
  setFocusedCoordinate, 
  hasHighRiskZones,
  userLocation,
  userWeather,
  selectedCell,
  setSelectedCell,
  searchedPlace,
  searchedPlaceWeather
}) {
  const gridCenter = [12.5, 77.5];
  const gridZoom = 7;

  // Center coordinate resolver
  let activeCenter = gridCenter;
  let activeZoom = gridZoom;

  if (searchedPlace) {
    activeCenter = [searchedPlace.latitude, searchedPlace.longitude];
    activeZoom = 12; // Zoom in to searched position
  } else if (hasHighRiskZones) {
    if (focusedCoordinate) {
      activeCenter = focusedCoordinate;
      activeZoom = 8;
    }
  } else {
    if (userLocation) {
      activeCenter = userLocation;
      activeZoom = 12; // Zoom in to user position
    }
  }

  // Bounding box bounds generator (0.5 degrees per cell)
  const getCellBounds = (lat, lon) => {
    const halfSize = 0.25;
    return [
      [lat - halfSize, lon - halfSize],
      [lat + halfSize, lon + halfSize]
    ];
  };

  return (
    <div className="w-full h-full relative rounded-xl overflow-hidden border border-[rgba(157,78,221,0.2)] shadow-2xl flex-1 flex">
      <MapContainer
        center={activeCenter}
        zoom={activeZoom}
        className="w-full h-full"
        minZoom={4}
        maxZoom={14}
      >
        {/* Dark Theme Tile Layer */}
        <TileLayer
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors &copy; <a href="https://carto.com/attributions">CARTO</a>'
          url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
        />

        {/* Viewport Syncer */}
        <MapViewUpdater center={activeCenter} zoom={activeZoom} />

        {/* 1. GRID OVERLAY: Rendered if anomalies/threats are active */}
        {hasHighRiskZones && gridData.map((cell, index) => {
          const bounds = getCellBounds(cell.latitude, cell.longitude);
          const style = getRiskStyle(cell.risk_score);
          
          const isFocused = focusedCoordinate && 
                            Math.abs(focusedCoordinate[0] - cell.latitude) < 0.01 && 
                            Math.abs(focusedCoordinate[1] - cell.longitude) < 0.01;
                            
          const isSelected = selectedCell && 
                             Math.abs(selectedCell.latitude - cell.latitude) < 0.01 && 
                             Math.abs(selectedCell.longitude - cell.longitude) < 0.01;

          return (
            <Rectangle
              key={`${cell.latitude}-${cell.longitude}-${index}`}
              bounds={bounds}
              pathOptions={{
                ...style,
                ...((isFocused || isSelected) ? { color: '#FFF', weight: 3, fillOpacity: 0.75 } : {})
              }}
              eventHandlers={{
                click: () => {
                  setFocusedCoordinate([cell.latitude, cell.longitude]);
                  setSelectedCell(cell);
                }
              }}
            >
              <Popup>
                <div className="text-zinc-200 p-1 font-sans">
                  <h3 className="font-mono font-bold border-b border-zinc-700 pb-1 mb-2 text-sm flex justify-between items-center gap-4">
                    <span>GRID POSITION</span>
                    <span className="text-xs text-zinc-400">({cell.latitude.toFixed(2)}, {cell.longitude.toFixed(2)})</span>
                  </h3>
                  
                  <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs font-mono">
                    <span className="text-zinc-400">Threat Score:</span>
                    <span className={`font-bold text-right ${
                      cell.risk_score > 0.80 ? 'text-[#FF2A00] glow-orange animate-pulse' : 
                      cell.risk_score >= 0.40 ? 'text-[#FFB703] glow-amber' : 
                      'text-[#9D4EDD]'
                    }`}>
                      {(cell.risk_score * 100).toFixed(1)}%
                    </span>
                    
                    <span className="text-zinc-400">Temperature:</span>
                    <span className="text-right text-zinc-200">{cell.temperature.toFixed(1)}°C</span>
                    
                    <span className="text-zinc-400">Rel Humidity:</span>
                    <span className="text-right text-zinc-200">{cell.relative_humidity.toFixed(1)}%</span>
                    
                    <span className="text-zinc-400">Wind Velocity:</span>
                    <span className="text-right text-zinc-200">{cell.wind_speed.toFixed(1)} m/s</span>
                    
                    <span className="text-zinc-400">Wind Gust:</span>
                    <span className="text-right text-zinc-200">{cell.wind_gust.toFixed(1)} m/s</span>

                    <span className="text-zinc-400">Precip Rate:</span>
                    <span className="text-right text-[#9D4EDD]">{cell.precipitation_rate.toFixed(2)} mm/h</span>
                  </div>
                </div>
              </Popup>
            </Rectangle>
          );
        })}

        {/* 2. SEARCHED PLACE MARKER: Plot marker if user queried a place */}
        {searchedPlace && (
          <>
            <Marker position={[searchedPlace.latitude, searchedPlace.longitude]} icon={searchLocationIcon}>
              <Popup>
                <div className="text-zinc-200 font-sans p-1 min-w-[220px]">
                  <h3 className="font-bold border-b border-zinc-700 pb-1 mb-2 text-sm text-[#9D4EDD] font-mono flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-[#9D4EDD] animate-ping"></span>
                    <span>SEARCH TARGET</span>
                  </h3>
                  <p className="text-[10px] text-zinc-300 font-mono mb-2 truncate" title={searchedPlace.displayName}>
                    {searchedPlace.displayName}
                  </p>
                  {searchedPlaceWeather ? (
                    <div className="grid grid-cols-2 gap-y-1 text-xs font-mono">
                      <span className="text-zinc-400">Local Temp:</span>
                      <span className="text-right text-zinc-200">{searchedPlaceWeather.temperature.toFixed(1)}°C</span>
                      <span className="text-zinc-400">Humidity:</span>
                      <span className="text-right text-zinc-200">{searchedPlaceWeather.relative_humidity}%</span>
                      <span className="text-zinc-400">Wind Velocity:</span>
                      <span className="text-right text-zinc-200">{searchedPlaceWeather.wind_speed.toFixed(1)} m/s</span>
                      <span className="text-zinc-400">Precipitation:</span>
                      <span className="text-right text-zinc-200">{searchedPlaceWeather.precipitation_rate.toFixed(2)} mm/h</span>
                      <span className="text-zinc-400">Fire Risk score:</span>
                      <span className={`text-right font-bold ${
                        searchedPlaceWeather.risk_score > 0.80 ? 'text-[#FF2A00] animate-pulse' : 
                        searchedPlaceWeather.risk_score >= 0.40 ? 'text-[#FFB703]' : 
                        'text-emerald-400'
                      }`}>
                        {(searchedPlaceWeather.risk_score * 100).toFixed(1)}%
                      </span>
                    </div>
                  ) : (
                    <p className="text-[10px] text-zinc-400 italic">Calculating local risk core...</p>
                  )}
                </div>
              </Popup>
            </Marker>
            <Circle 
              center={[searchedPlace.latitude, searchedPlace.longitude]} 
              radius={2000} 
              pathOptions={{
                color: '#9D4EDD',
                fillColor: '#9D4EDD',
                fillOpacity: 0.1,
                weight: 1
              }}
            />
          </>
        )}

        {/* 3. DEFAULT GPS USER MARKER: Plot if no search target and grid nominal */}
        {!searchedPlace && !hasHighRiskZones && userLocation && (
          <>
            <Marker position={userLocation} icon={userLocationIcon}>
              <Popup>
                <div className="text-zinc-200 font-sans p-1 min-w-[200px]">
                  <h3 className="font-bold border-b border-zinc-700 pb-1 mb-2 text-sm text-emerald-400 font-mono flex items-center gap-1.5">
                    <span className="w-2 h-2 rounded-full bg-emerald-400 animate-ping"></span>
                    <span>SAFE ZONE (YOUR GPS)</span>
                  </h3>
                  <p className="text-xs text-zinc-300 font-mono mb-2">
                    Coordinates: {userLocation[0].toFixed(4)}°N, {userLocation[1].toFixed(4)}°E
                  </p>
                  {userWeather ? (
                    <div className="grid grid-cols-2 gap-y-1 text-xs font-mono">
                      <span className="text-zinc-400">Ambient Temp:</span>
                      <span className="text-right text-zinc-200">{userWeather.temperature.toFixed(1)}°C</span>
                      <span className="text-zinc-400">Humidity:</span>
                      <span className="text-right text-zinc-200">{userWeather.relative_humidity}%</span>
                      <span className="text-zinc-400">Wind Speed:</span>
                      <span className="text-right text-zinc-200">{userWeather.wind_speed.toFixed(1)} m/s</span>
                      <span className="text-zinc-400">Precipitation:</span>
                      <span className="text-right text-zinc-200">{userWeather.precipitation_rate.toFixed(1)} mm/h</span>
                      <span className="text-zinc-400">Local Fire Risk:</span>
                      <span className="text-right text-emerald-400 font-bold">{(userWeather.risk_score * 100).toFixed(1)}%</span>
                    </div>
                  ) : (
                    <p className="text-[10px] text-zinc-400 italic">Syncing weather details...</p>
                  )}
                </div>
              </Popup>
            </Marker>
            <Circle 
              center={userLocation} 
              radius={2000} 
              pathOptions={{
                color: '#10B981',
                fillColor: '#10B981',
                fillOpacity: 0.1,
                weight: 1
              }}
            />
          </>
        )}
      </MapContainer>

      {/* Overlay status panel */}
      <div className="absolute top-4 right-4 z-[999] pointer-events-none flex flex-col gap-2 font-mono text-xs">
        <div className="bg-[#16161F]/90 border border-[rgba(157,78,221,0.3)] text-zinc-300 px-3 py-1.5 rounded backdrop-blur shadow-md flex gap-4">
          {searchedPlace ? (
            <div className="flex items-center gap-1.5 text-[#9D4EDD] font-bold">
              <span className="w-2 h-2 rounded bg-[#9D4EDD] animate-pulse"></span>
              <span>INSPECTING SEARCH POSITION</span>
            </div>
          ) : hasHighRiskZones ? (
            <>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FF2A00] inline-block animate-pulse"></span>
                <span>HIGH &gt;80%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#FFB703] inline-block"></span>
                <span>MOD 40-80%</span>
              </div>
              <div className="flex items-center gap-1.5">
                <span className="w-2.5 h-2.5 rounded-full bg-[#7B2CBF] inline-block"></span>
                <span>LOW &lt;40%</span>
              </div>
            </>
          ) : (
            <div className="flex items-center gap-1.5 text-emerald-400 font-bold">
              <span className="w-2 h-2 rounded bg-emerald-400 animate-pulse"></span>
              <span>GPS CURRENT LOCATION ACTIVE</span>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
