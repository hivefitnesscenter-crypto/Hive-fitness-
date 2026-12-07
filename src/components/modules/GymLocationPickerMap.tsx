import { useState } from 'react';
import { APIProvider, AdvancedMarker, Map as GoogleMap, Pin } from '@vis.gl/react-google-maps';
import { Crosshair, MapPin } from 'lucide-react';

interface GymLocationPickerMapProps {
  lat: number;
  lng: number;
  radiusMeters: number;
  gymAddress: string;
  onChangeLocation: (next: { lat: number; lng: number }) => void;
  onChangeRadius: (radiusMeters: number) => void;
  onChangeAddress: (address: string) => void;
}

const FALLBACK_CENTER = { lat: 13.0827, lng: 80.2707 };

export function GymLocationPickerMap({
  lat,
  lng,
  radiusMeters,
  gymAddress,
  onChangeLocation,
  onChangeRadius,
  onChangeAddress,
}: GymLocationPickerMapProps) {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;
  const [locating, setLocating] = useState(false);
  const [geoError, setGeoError] = useState<string | null>(null);

  const activeLat = Number.isFinite(lat) && lat !== 0 ? lat : FALLBACK_CENTER.lat;
  const activeLng = Number.isFinite(lng) && lng !== 0 ? lng : FALLBACK_CENTER.lng;

  function handleUseCurrentGps() {
    if (!navigator.geolocation) {
      setGeoError('Geolocation is not supported in this browser.');
      return;
    }
    setLocating(true);
    setGeoError(null);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        onChangeLocation({
          lat: Math.round(pos.coords.latitude * 1000000) / 1000000,
          lng: Math.round(pos.coords.longitude * 1000000) / 1000000,
        });
        setLocating(false);
      },
      (err) => {
        setGeoError(err.message || 'Unable to capture current GPS coordinates.');
        setLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 0 },
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-display text-sm font-semibold text-[#F4F5F7] flex items-center gap-2">
            <MapPin className="w-4 h-4 text-[#D4AF37]" />
            <span>Gym GPS Perimeter &amp; Attendance Location</span>
          </h4>
          <p className="text-xs text-[#8D95A3]">
            Click on the map to pin the exact HiveFitness gym entrance or capture your current GPS coordinates.
          </p>
        </div>
        <button
          type="button"
          onClick={handleUseCurrentGps}
          disabled={locating}
          className="min-h-[40px] px-4 py-2 rounded-xl bg-[#171921] border border-[#D4AF37]/40 text-xs font-semibold text-[#E6C667] flex items-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Crosshair className="w-4 h-4" />
          <span>{locating ? 'Capturing GPS...' : 'Use Current Gym GPS'}</span>
        </button>
      </div>

      {geoError && (
        <div className="text-xs text-[#FCA5A5] bg-[#2B1215] border border-[#7F1D1D] rounded-xl px-3 py-2">
          {geoError}
        </div>
      )}

      {apiKey ? (
        <div className="w-full h-[300px] rounded-2xl overflow-hidden border border-[#272932] bg-[#070709]">
          <APIProvider apiKey={apiKey} libraries={['marker']}>
            <GoogleMap
              mapId="DEMO_MAP_ID"
              internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
              defaultCenter={{ lat: activeLat, lng: activeLng }}
              center={{ lat: activeLat, lng: activeLng }}
              defaultZoom={17}
              gestureHandling="greedy"
              onClick={(e) => {
                const latLng = e.detail?.latLng;
                if (latLng) {
                  onChangeLocation({
                    lat: Math.round(latLng.lat * 1000000) / 1000000,
                    lng: Math.round(latLng.lng * 1000000) / 1000000,
                  });
                }
              }}
            >
              <AdvancedMarker
                position={{ lat: activeLat, lng: activeLng }}
                title="HiveFitness Gym Location"
              >
                <Pin background="#D4AF37" borderColor="#070709" glyphColor="#070709" />
              </AdvancedMarker>
            </GoogleMap>
          </APIProvider>
        </div>
      ) : (
        <div className="w-full h-[180px] rounded-2xl border border-[#272932] bg-[#090A0D] flex flex-col items-center justify-center p-4 text-center space-y-1.5">
          <MapPin className="w-6 h-6 text-[#D4AF37]" />
          <div className="text-xs font-medium text-[#F4F5F7]">
            Interactive Map preview awaits `VITE_GOOGLE_MAPS_API_KEY`.
          </div>
          <div className="text-[11px] text-[#8D95A3]">
            Use &ldquo;Use Current Gym GPS&rdquo; or enter latitude/longitude directly below.
          </div>
        </div>
      )}

      <div className="grid sm:grid-cols-3 gap-3">
        <label className="block space-y-1">
          <span className="text-xs text-[#C0C5CE]">Gym Latitude</span>
          <input
            type="number"
            step="0.000001"
            value={activeLat}
            onChange={(e) =>
              onChangeLocation({
                lat: Number(e.target.value) || 0,
                lng: activeLng,
              })
            }
            className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[#C0C5CE]">Gym Longitude</span>
          <input
            type="number"
            step="0.000001"
            value={activeLng}
            onChange={(e) =>
              onChangeLocation({
                lat: activeLat,
                lng: Number(e.target.value) || 0,
              })
            }
            className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs text-[#C0C5CE]">Allowed GPS Radius (meters)</span>
          <input
            type="number"
            min={5}
            max={1000}
            value={radiusMeters}
            onChange={(e) => onChangeRadius(Math.max(5, Number(e.target.value) || 10))}
            className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs font-mono text-[#F4F5F7]"
          />
        </label>
      </div>

      <label className="block space-y-1">
        <span className="text-xs text-[#C0C5CE]">Gym Street Address</span>
        <input
          type="text"
          value={gymAddress}
          onChange={(e) => onChangeAddress(e.target.value)}
          placeholder="HiveFitness Center Address"
          className="w-full min-h-[42px] bg-[#070709] border border-[#272932] rounded-xl px-3 py-2 text-xs text-[#F4F5F7]"
        />
      </label>
    </div>
  );
}
