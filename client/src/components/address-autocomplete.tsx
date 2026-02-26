import { useRef, useEffect, useState, useCallback } from "react";
import { Input } from "@/components/ui/input";

interface AddressAutocompleteProps {
  value: string;
  onChange: (value: string) => void;
  onPlaceSelect?: (place: {
    address: string;
    city: string;
    state: string;
    zip: string;
    fullAddress: string;
  }) => void;
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  "data-testid"?: string;
}

let googleMapsApiKey: string = "";
let keyPromise: Promise<string> | null = null;

async function getApiKey(): Promise<string> {
  if (googleMapsApiKey) return googleMapsApiKey;
  if (keyPromise) return keyPromise;
  keyPromise = fetch("/api/admin/maps-key", { credentials: "include" })
    .then(r => r.ok ? r.json() : { key: "" })
    .then(d => {
      googleMapsApiKey = d.key || "";
      return googleMapsApiKey;
    })
    .catch(() => "");
  return keyPromise;
}

let scriptLoaded = false;
let scriptLoading = false;
const scriptCallbacks: (() => void)[] = [];

function loadGoogleMapsScript(apiKey: string): Promise<void> {
  if (scriptLoaded || (window as any).google?.maps?.places) {
    scriptLoaded = true;
    return Promise.resolve();
  }
  if (scriptLoading) {
    return new Promise(resolve => scriptCallbacks.push(resolve));
  }
  scriptLoading = true;
  return new Promise((resolve) => {
    const script = document.createElement("script");
    script.src = `https://maps.googleapis.com/maps/api/js?key=${apiKey}&libraries=places`;
    script.async = true;
    script.onload = () => {
      scriptLoaded = true;
      scriptLoading = false;
      resolve();
      scriptCallbacks.forEach(cb => cb());
      scriptCallbacks.length = 0;
    };
    script.onerror = () => {
      scriptLoading = false;
      resolve();
    };
    document.head.appendChild(script);
  });
}

export function AddressAutocomplete({
  value,
  onChange,
  onPlaceSelect,
  placeholder = "Start typing an address...",
  className,
  disabled,
  "data-testid": testId,
}: AddressAutocompleteProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const autocompleteRef = useRef<any>(null);
  const onChangeRef = useRef(onChange);
  const onPlaceSelectRef = useRef(onPlaceSelect);
  const [ready, setReady] = useState(false);

  onChangeRef.current = onChange;
  onPlaceSelectRef.current = onPlaceSelect;

  useEffect(() => {
    let cancelled = false;
    getApiKey().then(key => {
      if (!key || cancelled) return;
      loadGoogleMapsScript(key).then(() => {
        if (!cancelled) setReady(true);
      });
    });
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!ready || !inputRef.current || autocompleteRef.current) return;
    const google = (window as any).google;
    if (!google?.maps?.places) return;

    const ac = new google.maps.places.Autocomplete(inputRef.current, {
      types: ["address"],
      componentRestrictions: { country: "us" },
    });

    ac.addListener("place_changed", () => {
      const place = ac.getPlace();
      if (!place?.address_components) return;

      let street = "";
      let city = "";
      let state = "";
      let zip = "";

      for (const comp of place.address_components) {
        const types = comp.types;
        if (types.includes("street_number")) street = comp.long_name + " ";
        if (types.includes("route")) street += comp.long_name;
        if (types.includes("locality")) city = comp.long_name;
        if (types.includes("administrative_area_level_1")) state = comp.short_name;
        if (types.includes("postal_code")) zip = comp.long_name;
      }

      const fullAddress = place.formatted_address || [street.trim(), city, state, zip].filter(Boolean).join(", ");
      onChangeRef.current(fullAddress);
      onPlaceSelectRef.current?.({
        address: street.trim(),
        city,
        state,
        zip,
        fullAddress,
      });
    });

    autocompleteRef.current = ac;

    return () => {
      if (autocompleteRef.current) {
        google.maps.event.clearInstanceListeners(autocompleteRef.current);
        autocompleteRef.current = null;
      }
    };
  }, [ready]);

  const handleChange = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    onChangeRef.current(e.target.value);
  }, []);

  return (
    <Input
      ref={inputRef}
      type="text"
      value={value}
      onChange={handleChange}
      placeholder={placeholder}
      className={className}
      disabled={disabled}
      data-testid={testId}
    />
  );
}
