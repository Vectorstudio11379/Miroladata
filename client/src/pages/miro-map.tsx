import { useState, useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { APIProvider, Map, AdvancedMarker, InfoWindow, useMapsLibrary, useMap } from "@vis.gl/react-google-maps";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { MapPin, Building2, Users, Briefcase, CalendarCheck, Eye, EyeOff, ArrowLeft, Globe } from "lucide-react";
import { Link } from "wouter";
import { PageError } from "@/components/page-error";

type MapMarker = {
  type: "building" | "cleaner" | "proposal" | "meeting" | "nigerian_team";
  label: string;
  address: string;
  status: string;
  color: string;
  lat?: number | null;
  lng?: number | null;
  details?: Record<string, any>;
};

const MARKER_CONFIG: Record<string, { icon: typeof Building2; bgClass: string; label: string }> = {
  building: { icon: Building2, bgClass: "bg-yellow-500", label: "Buildings" },
  cleaner: { icon: Users, bgClass: "bg-red-500", label: "Cleaners / Partners" },
  proposal: { icon: Briefcase, bgClass: "bg-green-500", label: "Sales Proposals" },
  meeting: { icon: CalendarCheck, bgClass: "bg-blue-400", label: "Meetings" },
  nigerian_team: { icon: Globe, bgClass: "bg-purple-500", label: "Nigerian Team" },
};

function getMarkerColor(type: string): string {
  switch (type) {
    case "building": return "#EAB308";
    case "cleaner": return "#EF4444";
    case "proposal": return "#22C55E";
    case "meeting": return "#60A5FA";
    case "nigerian_team": return "#A855F7";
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

function MapContent({ markers }: { markers: MapMarker[] }) {
  const [geocodedMarkers, setGeocodedMarkers] = useState<MapMarker[]>([]);
  const [selectedMarker, setSelectedMarker] = useState<MapMarker | null>(null);
  const [filters, setFilters] = useState<Record<string, boolean>>({
    building: true,
    cleaner: true,
    proposal: true,
    meeting: true,
    nigerian_team: true,
  });
  const [geocoding, setGeocoding] = useState(false);
  const map = useMap();
  const hasFittedBounds = useRef(false);
  const coreLib = useMapsLibrary("core");
  const geocodingLib = useMapsLibrary("geocoding");
  const geocodeCache = useRef<Record<string, { lat: number; lng: number } | null>>({});

  useEffect(() => {
    const preGeocoded = markers.filter(m => m.lat != null && m.lng != null);
    const needsGeocoding = markers.filter(m => m.lat == null || m.lng == null);

    if (needsGeocoding.length === 0) {
      setGeocodedMarkers(preGeocoded);
      setGeocoding(false);
      return;
    }

    if (preGeocoded.length > 0) {
      setGeocodedMarkers(preGeocoded);
    }

    if (!geocodingLib) return;

    setGeocoding(true);
    const geocoder = new geocodingLib.Geocoder();
    let cancelled = false;

    async function run() {
      const results: MapMarker[] = [...preGeocoded];
      const batchSize = 5;

      for (let i = 0; i < needsGeocoding.length; i += batchSize) {
        if (cancelled) return;
        const batch = needsGeocoding.slice(i, i + batchSize);
        const promises = batch.map(async (marker) => {
          if (!marker.address) return null;
          if (geocodeCache.current[marker.address]) {
            const cached = geocodeCache.current[marker.address];
            if (cached) return { ...marker, lat: cached.lat, lng: cached.lng };
            return null;
          }
          try {
            const res = await geocoder.geocode({ address: marker.address });
            if (res.results?.[0]) {
              const loc = res.results[0].geometry.location;
              const coords = { lat: loc.lat(), lng: loc.lng() };
              geocodeCache.current[marker.address] = coords;
              return { ...marker, ...coords };
            }
            geocodeCache.current[marker.address] = null;
            return null;
          } catch {
            geocodeCache.current[marker.address] = null;
            return null;
          }
        });
        const batchResults = await Promise.all(promises);
        results.push(...batchResults.filter(Boolean) as MapMarker[]);
        if (!cancelled) setGeocodedMarkers([...results]);
        if (i + batchSize < needsGeocoding.length) {
          await new Promise(r => setTimeout(r, 200));
        }
      }
      if (!cancelled) setGeocoding(false);
    }

    run();
    return () => { cancelled = true; };
  }, [geocodingLib, markers]);

  const markersWithCoords = geocodedMarkers.filter(m => m.lat != null && m.lng != null);

  useEffect(() => {
    if (!map || !coreLib || hasFittedBounds.current || geocoding) return;
    if (markersWithCoords.length === 0) return;
    hasFittedBounds.current = true;
    if (markersWithCoords.length === 1) {
      map.setCenter({ lat: markersWithCoords[0].lat!, lng: markersWithCoords[0].lng! });
      map.setZoom(14);
      return;
    }
    const bounds = new coreLib.LatLngBounds();
    markersWithCoords.forEach(m => bounds.extend({ lat: m.lat!, lng: m.lng! }));
    map.fitBounds(bounds, 60);
  }, [map, coreLib, geocoding, markersWithCoords]);

  const filteredMarkers = markersWithCoords.filter(m => filters[m.type]);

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
          const count = markersWithCoords.filter(m => m.type === type).length;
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
            <AdvancedMarker
              key={`${marker.type}-${idx}`}
              position={{ lat: marker.lat!, lng: marker.lng! }}
              onClick={() => setSelectedMarker(marker)}
            >
              <MarkerPin type={marker.type} />
            </AdvancedMarker>
          ))}

          {selectedMarker && selectedMarker.lat != null && selectedMarker.lng != null && (
            <InfoWindow
              position={{ lat: selectedMarker.lat, lng: selectedMarker.lng }}
              onCloseClick={() => setSelectedMarker(null)}
            >
              <div className="p-2 min-w-[240px] max-w-[320px]">
                <div className="flex items-center gap-2 mb-2">
                  <span
                    className="inline-block w-3 h-3 rounded-full shrink-0"
                    style={{ backgroundColor: getMarkerColor(selectedMarker.type) }}
                  />
                  <h3 className="font-bold text-sm text-gray-900">{selectedMarker.label}</h3>
                </div>
                <p className="text-xs text-gray-600 mb-1">{selectedMarker.address}</p>
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-medium capitalize text-gray-700">
                    {MARKER_CONFIG[selectedMarker.type]?.label || selectedMarker.type}
                  </span>
                  <span className="text-xs font-medium capitalize text-gray-600">{selectedMarker.status}</span>
                </div>
                {selectedMarker.details && (
                  <div className="border-t border-gray-200 pt-2 mt-1 space-y-1">
                    {Object.entries(selectedMarker.details).map(([key, value]) => {
                      if (value === null || value === undefined || value === "") return null;
                      const labels: Record<string, string> = {
                        buildingType: "Type", contactName: "Contact", contactEmail: "Email",
                        contactPhone: "Phone", pointOfContact: "POC", grossRevenue: "Revenue",
                        laborCost: "Labor Cost", startDate: "Start Date", notes: "Notes",
                        partnerName: "Partner", schedule: "Schedule", email: "Email",
                        phone: "Phone", region: "Region", payRate: "Pay Rate",
                        priceQuote: "Price Quote", meetingDate: "Meeting Date", pocName: "POC",
                        pocPhone: "POC Phone", pocEmail: "POC Email", meetingTime: "Time",
                        appSetter: "App Setter",
                        position: "Position", hierarchyLevel: "Level",
                      };
                      const displayLabel = labels[key] || key;
                      let displayValue = String(value);
                      if (key === "grossRevenue" || key === "laborCost" || key === "payRate" || key === "priceQuote") {
                        const num = parseFloat(displayValue);
                        displayValue = isNaN(num) ? displayValue : `$${num.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                      }
                      return (
                        <div key={key} className="flex justify-between gap-2 text-xs">
                          <span className="text-gray-500 shrink-0">{displayLabel}:</span>
                          <span className="text-gray-800 font-medium text-right break-words">{displayValue}</span>
                        </div>
                      );
                    })}
                  </div>
                )}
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

  const { data: markers, isLoading, isError, error, refetch } = useQuery<MapMarker[]>({
    queryKey: ["/api/admin/map-data"],
  });

  const apiKey = keyData?.key || "";

  if (isLoading) {
    return (
      <div className="p-6 space-y-4">
        <div className="flex items-center gap-3 mb-6">
          <MapPin className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold" data-testid="text-miro-map-title">MiroMap</h1>
        </div>
        <Skeleton className="h-[600px] w-full rounded-lg" />
      </div>
    );
  }

  if (isError) {
    return <PageError message={error?.message} onRetry={refetch} />;
  }

  if (!apiKey) {
    return (
      <div className="p-6">
        <div className="flex items-center gap-3 mb-6">
          <MapPin className="w-6 h-6 text-primary" />
          <h1 className="text-2xl font-bold">MiroMap</h1>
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
        <h1 className="text-2xl font-bold" data-testid="text-miro-map-title">MiroMap</h1>
        <Badge variant="outline" className="ml-2" data-testid="badge-marker-count">
          {markers?.length || 0} locations
        </Badge>
      </div>

      <div className="flex-1">
        <APIProvider apiKey={apiKey}>
          <MapContent markers={markers || []} />
        </APIProvider>
      </div>
    </div>
  );
}
