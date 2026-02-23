import { useState, useEffect, useCallback, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { APIProvider, Map, AdvancedMarker, InfoWindow } from "@vis.gl/react-google-maps";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Building2, Users, Briefcase, CalendarCheck, Eye, EyeOff, ArrowLeft } from "lucide-react";
import { Link } from "wouter";

type MapMarker = {
  type: "building" | "cleaner" | "proposal" | "meeting";
  label: string;
  address: string;
  status: string;
  color: string;
  lat?: number;
  lng?: number;
};

const MARKER_CONFIG: Record<string, { icon: typeof Building2; bgClass: string; label: string }> = {
  building: { icon: Building2, bgClass: "bg-yellow-500", label: "Buildings" },
  cleaner: { icon: Users, bgClass: "bg-red-500", label: "Cleaners / Partners" },
  proposal: { icon: Briefcase, bgClass: "bg-blue-500", label: "Sales Proposals" },
  meeting: { icon: CalendarCheck, bgClass: "bg-blue-400", label: "Meetings" },
};

function getMarkerColor(type: string): string {
  switch (type) {
    case "building": return "#EAB308";
    case "cleaner": return "#EF4444";
    case "proposal": return "#3B82F6";
    case "meeting": return "#60A5FA";
    default: return "#9CA3AF";
  }
}

function MarkerPin({ type }: { type: string }) {
  const color = getMarkerColor(type);
  return (
    <div
      className="flex items-center justify-center w-8 h-8 rounded-full border-2 border-white shadow-lg cursor-pointer"
      style={{ backgroundColor: color }}
    >
      <MapPin className="w-4 h-4 text-white" />
    </div>
  );
}

function GeocodedMap({ markers, apiKey }: { markers: MapMarker[]; apiKey: string }) {
  const [geocodedMarkers, setGeocodedMarkers] = useState<MapMarker[]>([]);
  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(null);
  const [filters, setFilters] = useState<Record<string, boolean>>({
    building: true,
    cleaner: true,
    proposal: true,
    meeting: true,
  });
  const geocodeCache = useRef<Record<string, { lat: number; lng: number } | null>>({});
  const [geocoding, setGeocoding] = useState(true);

  const geocodeAddresses = useCallback(async () => {
    if (!markers.length) { setGeocoding(false); return; }
    const google = (window as any).google;
    if (!google?.maps) { setGeocoding(false); return; }
    const geocoder = new google.maps.Geocoder();

    const results: MapMarker[] = [];
    const batchSize = 5;

    for (let i = 0; i < markers.length; i += batchSize) {
      const batch = markers.slice(i, i + batchSize);
      const promises = batch.map(async (marker) => {
        if (!marker.address) return null;
        if (geocodeCache.current[marker.address]) {
          const cached = geocodeCache.current[marker.address];
          if (cached) return { ...marker, lat: cached.lat, lng: cached.lng };
          return null;
        }
        try {
          const res = await new Promise<any>((resolve, reject) => {
            geocoder.geocode({ address: marker.address }, (r: any, s: any) => {
              if (s === "OK" && r?.[0]) resolve(r[0]);
              else reject(s);
            });
          });
          const loc = res.geometry.location;
          const coords = { lat: loc.lat(), lng: loc.lng() };
          geocodeCache.current[marker.address] = coords;
          return { ...marker, ...coords };
        } catch {
          geocodeCache.current[marker.address] = null;
          return null;
        }
      });
      const batchResults = await Promise.all(promises);
      results.push(...batchResults.filter(Boolean) as MapMarker[]);
      setGeocodedMarkers([...results]);
      if (i + batchSize < markers.length) {
        await new Promise(r => setTimeout(r, 200));
      }
    }
    setGeocoding(false);
  }, [markers]);

  useEffect(() => {
    const google = (window as any).google;
    if (google?.maps) {
      geocodeAddresses();
    } else {
      const checkInterval = setInterval(() => {
        if ((window as any).google?.maps) {
          clearInterval(checkInterval);
          geocodeAddresses();
        }
      }, 500);
      return () => clearInterval(checkInterval);
    }
  }, [geocodeAddresses]);

  const filteredMarkers = geocodedMarkers.filter(m => filters[m.type]);

  const center = filteredMarkers.length > 0
    ? { lat: filteredMarkers.reduce((s, m) => s + (m.lat || 0), 0) / filteredMarkers.length, lng: filteredMarkers.reduce((s, m) => s + (m.lng || 0), 0) / filteredMarkers.length }
    : { lat: 39.8283, lng: -98.5795 };

  const toggleFilter = (type: string) => {
    setFilters(f => ({ ...f, [type]: !f[type] }));
    setSelectedMarker(null);
  };

  return (
    <div className="flex flex-col h-full">
      <div className="flex flex-wrap gap-2 p-3 bg-card border-b">
        {Object.entries(MARKER_CONFIG).map(([type, config]) => {
          const Icon = config.icon;
          const count = geocodedMarkers.filter(m => m.type === type).length;
          return (
            <Button
              key={type}
              variant={filters[type] ? "default" : "outline"}
              size="sm"
              onClick={() => toggleFilter(type)}
              className={filters[type] ? `${config.bgClass} hover:opacity-80 text-white` : ""}
              data-testid={`button-filter-${type}`}
            >
              {filters[type] ? <Eye className="w-3.5 h-3.5 mr-1.5" /> : <EyeOff className="w-3.5 h-3.5 mr-1.5" />}
              <Icon className="w-3.5 h-3.5 mr-1.5" />
              {config.label} ({count})
            </Button>
          );
        })}
        {geocoding && (
          <Badge variant="outline" className="animate-pulse" data-testid="badge-geocoding">
            Geocoding addresses...
          </Badge>
        )}
      </div>

      <div className="flex-1 relative" style={{ minHeight: "500px" }}>
        <Map
          defaultCenter={center}
          defaultZoom={5}
          mapId="miro-map-main"
          gestureHandling="greedy"
          disableDefaultUI={false}
          style={{ width: "100%", height: "100%" }}
        >
          {filteredMarkers.map((marker, idx) => (
            marker.lat && marker.lng ? (
              <AdvancedMarker
                key={`${marker.type}-${idx}`}
                position={{ lat: marker.lat, lng: marker.lng }}
                onClick={() => setSelectedMarker(marker)}
              >
                <MarkerPin type={marker.type} />
              </AdvancedMarker>
            ) : null
          ))}

          {selectedMarker && selectedMarker.lat && selectedMarker.lng && (
            <InfoWindow
              position={{ lat: selectedMarker.lat, lng: selectedMarker.lng }}
              onCloseClick={() => setSelectedMarker(null)}
            >
              <div className="p-2 min-w-[200px]">
                <h3 className="font-bold text-sm text-gray-900 mb-1">{selectedMarker.label}</h3>
                <p className="text-xs text-gray-600 mb-1">{selectedMarker.address}</p>
                <div className="flex items-center gap-2 mt-1">
                  <span
                    className="inline-block w-3 h-3 rounded-full"
                    style={{ backgroundColor: getMarkerColor(selectedMarker.type) }}
                  />
                  <span className="text-xs font-medium capitalize text-gray-700">
                    {MARKER_CONFIG[selectedMarker.type]?.label || selectedMarker.type}
                  </span>
                </div>
                <p className="text-xs text-gray-500 mt-1">
                  Status: <span className="font-medium capitalize">{selectedMarker.status}</span>
                </p>
              </div>
            </InfoWindow>
          )}
        </Map>
      </div>

      <div className="p-3 bg-card border-t">
        <div className="flex flex-wrap gap-4 text-xs">
          {Object.entries(MARKER_CONFIG).map(([type, config]) => (
            <div key={type} className="flex items-center gap-1.5">
              <span className={`w-3 h-3 rounded-full ${config.bgClass}`} />
              <span className="text-muted-foreground">{config.label}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function MiroMapPage() {
  const { data: keyData } = useQuery<{ key: string }>({
    queryKey: ["/api/admin/maps-key"],
  });

  const { data: markers, isLoading } = useQuery<MapMarker[]>({
    queryKey: ["/api/admin/map-data"],
  });

  const apiKey = keyData?.key || "";

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <div className="flex items-center gap-3 mb-6">
          <MapPin className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold" data-testid="text-miro-map-title">Miro Map</h1>
        </div>
        <Skeleton className="h-[600px] w-full rounded-lg" />
      </div>
    );
  }

  if (!apiKey) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <MapPin className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold">Miro Map</h1>
        </div>
        <Card>
          <CardContent className="p-8 text-center">
            <MapPin className="w-10 h-10 mx-auto text-muted-foreground/40 mb-3" />
            <p className="text-muted-foreground">Google Maps API key not configured</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="h-full flex flex-col">
      <div className="flex items-center gap-3 p-4 border-b">
        <Link href="/">
          <Button variant="ghost" size="icon" data-testid="button-back-dashboard">
            <ArrowLeft className="w-4 h-4" />
          </Button>
        </Link>
        <MapPin className="w-6 h-6 text-primary" />
        <h1 className="text-2xl font-bold" data-testid="text-miro-map-title">Miro Map</h1>
        <Badge variant="outline" className="ml-2" data-testid="badge-marker-count">
          {markers?.length || 0} locations
        </Badge>
      </div>

      <div className="flex-1">
        <APIProvider apiKey={apiKey}>
          <GeocodedMap markers={markers || []} apiKey={apiKey} />
        </APIProvider>
      </div>
    </div>
  );
}
