import { useState, useEffect, useRef, useCallback } from "react";
import { useQuery, useMutation } from "@tanstack/react-query";
import { queryClient, apiRequest } from "@/lib/queryClient";
import { useAuth } from "@/lib/auth";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AddressAutocomplete } from "@/components/address-autocomplete";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Checkbox } from "@/components/ui/checkbox";
import { useToast } from "@/hooks/use-toast";
import { Loader2, Upload, X, FileText, CheckCircle2, Clock, AlertTriangle, LogOut } from "lucide-react";
import { PageError } from "@/components/page-error";
import type { PartnerQuestionnaire } from "@shared/schema";

const SERVICES_OPTIONS = [
  "Commercial Cleaning", "Janitorial Services", "Floor Care", "Window Cleaning",
  "Carpet Cleaning", "Post-Construction Cleanup", "Pressure Washing",
  "Sanitization/Disinfection", "Restroom Supplies", "Trash Removal", "Other"
];

const FACILITY_TYPE_OPTIONS = [
  "Office Buildings", "Medical/Healthcare", "Schools/Education", "Retail Stores",
  "Restaurants/Food Service", "Warehouses/Industrial", "Government Buildings",
  "Churches/Religious", "Gyms/Fitness Centers", "Daycares", "Other"
];

const DAYS_OF_WEEK = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

const DOC_FIELDS = [
  { key: "driverLicenseFile", label: "Driver's License" },
  { key: "w9File", label: "W-9 Form" },
  { key: "insuranceFile", label: "Insurance Certificate" },
] as const;

type FormData = {
  serviceType: string;
  companyOrIndividual: string;
  companyName: string;
  mainEmail: string;
  mainPhone: string;
  mailingAddress: string;
  mailingZip: string;
  yearOfFormation: string;
  companyType: string;
  cleaningStaffSize: string;
  employeeType: string;
  startAvailability: string;
  servicesProvided: string[];
  facilityTypes: string[];
  township: string;
  operatingDays: string[];
  available247: boolean;
  operatingHours: string;
  mainContactName: string;
  mainContactPosition: string;
  mainContactPhone: string;
  mainContactEmail: string;
  secondaryContactName: string;
  secondaryContactPosition: string;
  secondaryContactPhone: string;
  secondaryContactEmail: string;
  references: string;
  referencePhone: string;
  partnershipExpectations: string;
};

const emptyForm: FormData = {
  serviceType: "", companyOrIndividual: "", companyName: "", mainEmail: "", mainPhone: "",
  mailingAddress: "", mailingZip: "", yearOfFormation: "", companyType: "", cleaningStaffSize: "",
  employeeType: "", startAvailability: "", servicesProvided: [], facilityTypes: [],
  township: "", operatingDays: [], available247: false, operatingHours: "",
  mainContactName: "", mainContactPosition: "", mainContactPhone: "", mainContactEmail: "",
  secondaryContactName: "", secondaryContactPosition: "", secondaryContactPhone: "", secondaryContactEmail: "",
  references: "", referencePhone: "", partnershipExpectations: "",
};

function FormField({ label, required, error, children }: { label: string; required?: boolean; error?: boolean; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <Label className="text-white text-sm font-semibold">
        {label}
        {required && <span className="text-red-400 ml-1">*</span>}
      </Label>
      <div className={error ? "ring-2 ring-red-500 rounded-md" : ""}>
        {children}
      </div>
    </div>
  );
}

function isUnauthorizedError(err: any): boolean {
  const msg = (err?.message || "").toLowerCase();
  return msg.includes("unauthorized") || msg.includes("401");
}

const SESSION_EXPIRED_MSG = "Your session has expired. Please log in again and retry.";

export default function PartnerQuestionnaire() {
  const { user, logout } = useAuth();
  const { toast } = useToast();
  const [form, setForm] = useState<FormData>(emptyForm);
  const [initialized, setInitialized] = useState(false);
  const [autoSaveStatus, setAutoSaveStatus] = useState<"" | "saving" | "saved">("");
  const [fieldErrors, setFieldErrors] = useState<Set<string>>(new Set());
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formRef = useRef<FormData>(emptyForm);

  const { data: questionnaire, isLoading, isFetched, isError, error, refetch } = useQuery<PartnerQuestionnaire | null>({
    queryKey: ["/api/partner-questionnaire"],
  });

  useEffect(() => {
    if (isFetched && !initialized) {
      if (questionnaire) {
        setForm({
          serviceType: questionnaire.serviceType || "",
          companyOrIndividual: questionnaire.companyOrIndividual || "",
          companyName: questionnaire.companyName || "",
          mainEmail: questionnaire.mainEmail || "",
          mainPhone: questionnaire.mainPhone || "",
          mailingAddress: questionnaire.mailingAddress || "",
          mailingZip: questionnaire.mailingZip || "",
          yearOfFormation: questionnaire.yearOfFormation || "",
          companyType: questionnaire.companyType || "",
          cleaningStaffSize: questionnaire.cleaningStaffSize || "",
          employeeType: questionnaire.employeeType || "",
          startAvailability: questionnaire.startAvailability || "",
          servicesProvided: questionnaire.servicesProvided || [],
          facilityTypes: questionnaire.facilityTypes || [],
          township: questionnaire.township || "",
          operatingDays: questionnaire.operatingDays || [],
          available247: questionnaire.available247 || false,
          operatingHours: questionnaire.operatingHours || "",
          mainContactName: questionnaire.mainContactName || "",
          mainContactPosition: questionnaire.mainContactPosition || "",
          mainContactPhone: questionnaire.mainContactPhone || "",
          mainContactEmail: questionnaire.mainContactEmail || "",
          secondaryContactName: questionnaire.secondaryContactName || "",
          secondaryContactPosition: questionnaire.secondaryContactPosition || "",
          secondaryContactPhone: questionnaire.secondaryContactPhone || "",
          secondaryContactEmail: questionnaire.secondaryContactEmail || "",
          references: (questionnaire as any).references || "",
          referencePhone: questionnaire.referencePhone || "",
          partnershipExpectations: questionnaire.partnershipExpectations || "",
        });
      }
      setInitialized(true);
    }
  }, [isFetched, initialized]);

  useEffect(() => {
    formRef.current = form;
  }, [form]);

  const saveFormToServer = useCallback(async (formData: FormData, silent = false, skipInvalidate = false) => {
    try {
      await apiRequest("POST", "/api/partner-questionnaire", formData);
      if (!skipInvalidate) {
        queryClient.invalidateQueries({ queryKey: ["/api/partner-questionnaire"] });
      }
      return true;
    } catch (err: any) {
      if (isUnauthorizedError(err)) {
        toast({ title: "Session Expired", description: SESSION_EXPIRED_MSG, variant: "destructive", duration: Infinity });
      } else if (!silent) {
        toast({ title: "Error saving", description: err.message, variant: "destructive" });
      }
      return false;
    }
  }, [toast]);

  useEffect(() => {
    if (!initialized) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(async () => {
      setAutoSaveStatus("saving");
      const success = await saveFormToServer(formRef.current, true, true);
      setAutoSaveStatus(success ? "saved" : "");
      if (success) {
        setTimeout(() => setAutoSaveStatus(""), 3000);
      }
    }, 3000);
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [form, initialized, saveFormToServer]);

  const saveMutation = useMutation({
    mutationFn: async () => {
      await apiRequest("POST", "/api/partner-questionnaire", form);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-questionnaire"] });
      toast({ title: "Draft saved", description: "Your progress has been saved." });
    },
    onError: (err: any) => {
      if (isUnauthorizedError(err)) {
        toast({ title: "Session Expired", description: SESSION_EXPIRED_MSG, variant: "destructive", duration: Infinity });
      } else {
        toast({ title: "Error", description: err.message, variant: "destructive" });
      }
    },
  });

  const submitMutation = useMutation({
    mutationFn: async () => {
      try {
        await apiRequest("POST", "/api/partner-questionnaire", form);
      } catch (err: any) {
        if (isUnauthorizedError(err)) throw new Error(SESSION_EXPIRED_MSG);
        throw err;
      }
      try {
        await apiRequest("POST", "/api/partner-questionnaire/submit", form);
      } catch (err: any) {
        if (isUnauthorizedError(err)) throw new Error(SESSION_EXPIRED_MSG);
        throw err;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-questionnaire"] });
      queryClient.invalidateQueries({ queryKey: ["/api/auth/me"] });
      toast({ title: "Submitted", description: "Your questionnaire has been submitted for review." });
    },
    onError: (err: any) => {
      if (isUnauthorizedError(err)) {
        toast({ title: "Session Expired", description: SESSION_EXPIRED_MSG, variant: "destructive", duration: Infinity });
      } else {
        toast({ title: "Error", description: err.message, variant: "destructive" });
      }
    },
  });

  const uploadMutation = useMutation({
    mutationFn: async ({ field, file }: { field: string; file: File }) => {
      if (file.size > 10 * 1024 * 1024) {
        throw new Error("File is too large. Maximum size is 10MB.");
      }
      await apiRequest("POST", "/api/partner-questionnaire", formRef.current);
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120000);
      try {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch(`/api/partner-questionnaire/upload/${field}`, {
          method: "POST",
          body: formData,
          credentials: "include",
          signal: controller.signal,
        });
        if (res.status === 401) throw new Error("Your session expired. Please log in again and retry.");
        if (res.status === 413) throw new Error("File is too large. Maximum size is 10MB.");
        if (!res.ok) {
          const err = await res.json().catch(() => ({ message: "Upload failed" }));
          throw new Error(err.message || "Upload failed");
        }
        return res.json();
      } catch (err: any) {
        if (err.name === "AbortError") throw new Error("Upload timed out. Please try a smaller file or check your connection.");
        throw err;
      } finally {
        clearTimeout(timeout);
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-questionnaire"] });
      toast({ title: "File uploaded" });
    },
    onError: (err: any) => {
      toast({ title: "Upload error", description: err.message, variant: "destructive" });
    },
  });

  const deleteDocMutation = useMutation({
    mutationFn: async (field: string) => {
      await apiRequest("DELETE", `/api/partner-questionnaire/document/${field}`);
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["/api/partner-questionnaire"] });
      toast({ title: "File removed" });
    },
  });

  const update = (key: keyof FormData, value: any) => {
    setForm(f => ({ ...f, [key]: value }));
    setFieldErrors(prev => {
      if (!prev.has(key)) return prev;
      const next = new Set(prev);
      next.delete(key);
      return next;
    });
  };

  const toggleArrayItem = (key: "servicesProvided" | "facilityTypes" | "operatingDays", item: string) => {
    setForm(f => {
      const updated = f[key].includes(item) ? f[key].filter(i => i !== item) : [...f[key], item];
      if (updated.length > 0) {
        setFieldErrors(prev => {
          if (!prev.has(key)) return prev;
          const next = new Set(prev);
          next.delete(key);
          return next;
        });
      }
      return { ...f, [key]: updated };
    });
  };

  const handleSubmit = () => {
    const requiredText: (keyof FormData)[] = [
      "serviceType", "companyOrIndividual", "companyName", "mainEmail", "mainPhone",
      "mailingAddress", "mailingZip", "yearOfFormation", "companyType", "cleaningStaffSize",
      "employeeType", "startAvailability",
      "township", "operatingHours",
      "mainContactName", "mainContactPosition", "mainContactPhone", "mainContactEmail",
      "references", "referencePhone",
      "partnershipExpectations",
    ];
    const missingText = requiredText.filter(f => !form[f]);

    const missingArrayKeys: string[] = [];
    const missingArrayLabels: string[] = [];
    if (form.servicesProvided.length === 0) { missingArrayKeys.push("servicesProvided"); missingArrayLabels.push("Services Provided"); }
    if (form.facilityTypes.length === 0) { missingArrayKeys.push("facilityTypes"); missingArrayLabels.push("Facility Types"); }
    if (form.operatingDays.length === 0) { missingArrayKeys.push("operatingDays"); missingArrayLabels.push("Operating Days"); }

    const missingDocKeys: string[] = [];
    const missingDocLabels: string[] = [];
    if (questionnaire) {
      if (!(questionnaire as any).driverLicenseFile) { missingDocKeys.push("driverLicenseFile"); missingDocLabels.push("Driver's License"); }
      if (!(questionnaire as any).w9File) { missingDocKeys.push("w9File"); missingDocLabels.push("W-9 Form"); }
      if (!(questionnaire as any).insuranceFile) { missingDocKeys.push("insuranceFile"); missingDocLabels.push("Insurance Certificate"); }
    } else {
      missingDocKeys.push("driverLicenseFile", "w9File", "insuranceFile");
      missingDocLabels.push("Driver's License", "W-9 Form", "Insurance Certificate");
    }

    const allMissingKeys = new Set<string>([...missingText, ...missingArrayKeys, ...missingDocKeys]);
    const totalMissing = allMissingKeys.size;

    if (totalMissing > 0) {
      setFieldErrors(allMissingKeys);

      const testIdMap: Record<string, string> = {
        serviceType: "input-service-type",
        companyOrIndividual: "select-company-individual",
        companyName: "input-company-name",
        mainEmail: "input-main-email",
        mainPhone: "input-main-phone",
        mailingAddress: "input-mailing-address",
        mailingZip: "input-mailing-zip",
        yearOfFormation: "input-year-formation",
        companyType: "select-company-type",
        cleaningStaffSize: "select-staff-size",
        employeeType: "select-employee-type",
        startAvailability: "input-start-availability",
        servicesProvided: "check-service-commercial-cleaning",
        facilityTypes: "check-facility-office-buildings",
        township: "input-township",
        operatingDays: "check-day-monday",
        operatingHours: "input-operating-hours",
        mainContactName: "input-main-contact-name",
        mainContactPosition: "input-main-contact-position",
        mainContactPhone: "input-main-contact-phone",
        mainContactEmail: "input-main-contact-email",
        references: "input-references",
        referencePhone: "input-reference-phone",
        partnershipExpectations: "input-partnership-expectations",
        driverLicenseFile: "input-upload-driverLicenseFile",
        w9File: "input-upload-w9File",
        insuranceFile: "input-upload-insuranceFile",
      };

      const allMissingOrdered = [...missingText, ...missingArrayKeys, ...missingDocKeys];
      for (const key of allMissingOrdered) {
        const testId = testIdMap[key];
        if (testId) {
          const el = document.querySelector(`[data-testid="${testId}"]`);
          if (el) {
            el.scrollIntoView({ behavior: "smooth", block: "center" });
            break;
          }
        }
      }

      const parts: string[] = [];
      if (missingText.length > 0) parts.push(`${missingText.length} required field(s) not filled in`);
      if (missingArrayLabels.length > 0) parts.push(`Select at least one: ${missingArrayLabels.join(", ")}`);
      if (missingDocLabels.length > 0) parts.push(`Upload required: ${missingDocLabels.join(", ")}`);
      toast({ title: `${totalMissing} missing required field(s)`, description: parts.join(". ") + ".", variant: "destructive" });
      return;
    }

    setFieldErrors(new Set());
    submitMutation.mutate();
  };

  if (isError) return <PageError message={error?.message} onRetry={refetch} />;
  if (isLoading) {
    return (
      <div className="h-screen flex items-center justify-center bg-neutral-950">
        <Loader2 className="h-8 w-8 animate-spin text-red-500" />
      </div>
    );
  }

  if (questionnaire?.status === "submitted") {
    return (
      <div className="h-screen flex items-center justify-center bg-neutral-950 p-4">
        <Card className="max-w-lg w-full bg-neutral-900 border-neutral-700">
          <CardContent className="pt-8 pb-8 text-center space-y-4">
            <Clock className="h-16 w-16 mx-auto text-yellow-500" />
            <h2 className="text-xl font-bold text-white">Questionnaire Under Review</h2>
            <p className="text-neutral-300">Your partner questionnaire has been submitted and is being reviewed by the admin team. You'll get access once it's approved.</p>
            <Button variant="outline" onClick={() => logout()} data-testid="button-logout-pending" className="mt-4 border-neutral-600 text-white hover:bg-neutral-800">
              <LogOut className="h-4 w-4 mr-2" /> Sign Out
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  if (questionnaire?.status === "approved") {
    return (
      <div className="h-screen flex items-center justify-center bg-neutral-950 p-4">
        <Card className="max-w-lg w-full bg-neutral-900 border-neutral-700">
          <CardContent className="pt-8 pb-8 text-center space-y-4">
            <CheckCircle2 className="h-16 w-16 mx-auto text-green-500" />
            <h2 className="text-xl font-bold text-white">You're Approved!</h2>
            <p className="text-neutral-300">Your partner questionnaire has been approved. Refreshing...</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  const isDeclined = questionnaire?.status === "declined";
  const isResubmit = isDeclined;

  const inputStyles = "bg-neutral-800 border-neutral-600 text-white placeholder:text-neutral-500 focus:border-red-500 focus:ring-red-500/20";
  const selectStyles = "bg-neutral-800 border-neutral-600 text-white";
  const cardStyles = "bg-neutral-900 border-neutral-700";

  return (
    <div className="min-h-screen bg-neutral-950">
      <div className="border-b border-neutral-800 bg-neutral-900/80 backdrop-blur-sm sticky top-0 z-10">
        <div className="max-w-3xl mx-auto px-4 md:px-8 py-4 flex items-center justify-between">
          <div>
            <h1 className="text-xl md:text-2xl font-bold text-white">Partner Onboarding Questionnaire</h1>
            <p className="text-neutral-400 text-sm mt-0.5">Welcome, {user?.name}. Please complete this form to get started.</p>
          </div>
          <Button variant="ghost" size="sm" onClick={() => logout()} data-testid="button-logout-questionnaire" className="text-neutral-300 hover:text-white hover:bg-neutral-800">
            <LogOut className="h-4 w-4 mr-2" /> Sign Out
          </Button>
        </div>
      </div>

      <div className="max-w-3xl mx-auto px-4 md:px-8 py-6 space-y-6">
        {isDeclined && questionnaire?.adminNotes && (
          <Card className="bg-red-950/50 border-red-700">
            <CardContent className="pt-4 pb-4 flex gap-3">
              <AlertTriangle className="h-5 w-5 text-red-400 shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-red-300">Your submission was declined</p>
                <p className="text-red-200 text-sm mt-1">{questionnaire.adminNotes}</p>
                <p className="text-red-300 text-xs mt-2">Please correct the issues and resubmit.</p>
              </div>
            </CardContent>
          </Card>
        )}

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Company Information</CardTitle>
            <CardDescription className="text-neutral-400">Tell us about your company or individual operation</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField label="Service Type" required error={fieldErrors.has("serviceType")}>
                <Input value={form.serviceType} onChange={e => update("serviceType", e.target.value)} placeholder="e.g., Commercial Cleaning" className={inputStyles} data-testid="input-service-type" />
              </FormField>
              <FormField label="Company or Individual" required error={fieldErrors.has("companyOrIndividual")}>
                <Select value={form.companyOrIndividual} onValueChange={v => update("companyOrIndividual", v)}>
                  <SelectTrigger className={selectStyles} data-testid="select-company-individual"><SelectValue placeholder="Select..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="company">Company</SelectItem>
                    <SelectItem value="individual">Individual</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Company Name" required error={fieldErrors.has("companyName")}>
                <Input value={form.companyName} onChange={e => update("companyName", e.target.value)} placeholder="Company name" className={inputStyles} data-testid="input-company-name" />
              </FormField>
              <FormField label="Main Email" required error={fieldErrors.has("mainEmail")}>
                <Input type="email" value={form.mainEmail} onChange={e => update("mainEmail", e.target.value)} placeholder="email@example.com" className={inputStyles} data-testid="input-main-email" />
              </FormField>
              <FormField label="Main Phone" required error={fieldErrors.has("mainPhone")}>
                <Input value={form.mainPhone} onChange={e => update("mainPhone", e.target.value)} placeholder="(555) 123-4567" className={inputStyles} data-testid="input-main-phone" />
                <p className="text-red-500 font-bold text-sm mt-1" data-testid="text-sms-warning">MAKE SURE THIS IS A NUMBER THAT CAN RECEIVE SMS</p>
              </FormField>
              <FormField label="Mailing Address" required error={fieldErrors.has("mailingAddress")}>
                <AddressAutocomplete
                  data-testid="input-mailing-address"
                  value={form.mailingAddress}
                  onChange={v => update("mailingAddress", v)}
                  onPlaceSelect={place => {
                    update("mailingAddress", place.fullAddress);
                    if (place.zip) update("mailingZip", place.zip);
                  }}
                  placeholder="Full address"
                  className={inputStyles}
                />
              </FormField>
              <FormField label="Mailing Zip" required error={fieldErrors.has("mailingZip")}>
                <Input value={form.mailingZip} onChange={e => update("mailingZip", e.target.value)} placeholder="12345" className={inputStyles} data-testid="input-mailing-zip" />
              </FormField>
              <FormField label="Year of Formation" required error={fieldErrors.has("yearOfFormation")}>
                <Input value={form.yearOfFormation} onChange={e => update("yearOfFormation", e.target.value)} placeholder="e.g., 2020" className={inputStyles} data-testid="input-year-formation" />
              </FormField>
              <FormField label="Company Type" required error={fieldErrors.has("companyType")}>
                <Select value={form.companyType} onValueChange={v => update("companyType", v)}>
                  <SelectTrigger className={selectStyles} data-testid="select-company-type"><SelectValue placeholder="Select..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="llc">LLC</SelectItem>
                    <SelectItem value="sole_proprietorship">Sole Proprietorship</SelectItem>
                    <SelectItem value="corporation">Corporation</SelectItem>
                    <SelectItem value="partnership">Partnership</SelectItem>
                    <SelectItem value="other">Other</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Cleaning Staff Size" required error={fieldErrors.has("cleaningStaffSize")}>
                <Select value={form.cleaningStaffSize} onValueChange={v => update("cleaningStaffSize", v)}>
                  <SelectTrigger className={selectStyles} data-testid="select-staff-size"><SelectValue placeholder="Select..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="1">Just me</SelectItem>
                    <SelectItem value="2-5">2-5</SelectItem>
                    <SelectItem value="6-10">6-10</SelectItem>
                    <SelectItem value="11-25">11-25</SelectItem>
                    <SelectItem value="26-50">26-50</SelectItem>
                    <SelectItem value="50+">50+</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Employee Type" required error={fieldErrors.has("employeeType")}>
                <Select value={form.employeeType} onValueChange={v => update("employeeType", v)}>
                  <SelectTrigger className={selectStyles} data-testid="select-employee-type"><SelectValue placeholder="Select..." /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="w2">W-2 Employees</SelectItem>
                    <SelectItem value="1099">1099 Contractors</SelectItem>
                    <SelectItem value="both">Both</SelectItem>
                  </SelectContent>
                </Select>
              </FormField>
              <FormField label="Earliest Start Date" required error={fieldErrors.has("startAvailability")}>
                <Input type="date" value={form.startAvailability} onChange={e => update("startAvailability", e.target.value)} className={inputStyles} data-testid="input-start-availability" />
              </FormField>
            </div>
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Services & Capabilities</CardTitle>
            <CardDescription className="text-neutral-400">What services do you provide and what facility types do you serve?</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 space-y-6">
            <div>
              <Label className="text-white text-sm font-semibold mb-3 block">Services Provided <span className="text-red-400">*</span></Label>
              <div className={`grid grid-cols-2 md:grid-cols-3 gap-3 p-3 rounded-md ${fieldErrors.has("servicesProvided") ? "ring-2 ring-red-500" : ""}`}>
                {SERVICES_OPTIONS.map(s => (
                  <label key={s} className="flex items-center gap-2.5 text-sm cursor-pointer text-neutral-200 hover:text-white transition-colors">
                    <Checkbox checked={form.servicesProvided.includes(s)} onCheckedChange={() => toggleArrayItem("servicesProvided", s)} data-testid={`check-service-${s.toLowerCase().replace(/\s+/g, "-")}`} className="border-neutral-500 data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600" />
                    {s}
                  </label>
                ))}
              </div>
            </div>
            <div>
              <Label className="text-white text-sm font-semibold mb-3 block">Facility Types Served <span className="text-red-400">*</span></Label>
              <div className={`grid grid-cols-2 md:grid-cols-3 gap-3 p-3 rounded-md ${fieldErrors.has("facilityTypes") ? "ring-2 ring-red-500" : ""}`}>
                {FACILITY_TYPE_OPTIONS.map(f => (
                  <label key={f} className="flex items-center gap-2.5 text-sm cursor-pointer text-neutral-200 hover:text-white transition-colors">
                    <Checkbox checked={form.facilityTypes.includes(f)} onCheckedChange={() => toggleArrayItem("facilityTypes", f)} data-testid={`check-facility-${f.toLowerCase().replace(/[\s/]+/g, "-")}`} className="border-neutral-500 data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600" />
                    {f}
                  </label>
                ))}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Location & Availability</CardTitle>
          </CardHeader>
          <CardContent className="pt-6 space-y-5">
            <FormField label="Township / Service Area" required error={fieldErrors.has("township")}>
              <Input value={form.township} onChange={e => update("township", e.target.value)} placeholder="Enter your township or service area" className={inputStyles} data-testid="input-township" />
            </FormField>
            <div>
              <Label className="text-white text-sm font-semibold mb-3 block">Operating Days <span className="text-red-400">*</span></Label>
              <div className={`flex flex-wrap gap-3 p-3 rounded-md ${fieldErrors.has("operatingDays") ? "ring-2 ring-red-500" : ""}`}>
                {DAYS_OF_WEEK.map(d => (
                  <label key={d} className="flex items-center gap-2 text-sm cursor-pointer text-neutral-200 hover:text-white transition-colors">
                    <Checkbox checked={form.operatingDays.includes(d)} onCheckedChange={() => toggleArrayItem("operatingDays", d)} data-testid={`check-day-${d.toLowerCase()}`} className="border-neutral-500 data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600" />
                    {d}
                  </label>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <div className="flex items-center pt-5">
                <label className="flex items-center gap-2.5 text-sm cursor-pointer text-neutral-200 hover:text-white transition-colors">
                  <Checkbox checked={form.available247} onCheckedChange={(c) => update("available247", !!c)} data-testid="check-available-247" className="border-neutral-500 data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600" />
                  Available 24/7
                </label>
              </div>
              <FormField label="Operating Hours" required error={fieldErrors.has("operatingHours")}>
                <Input value={form.operatingHours} onChange={e => update("operatingHours", e.target.value)} placeholder="e.g., 6am - 10pm" className={inputStyles} data-testid="input-operating-hours" />
              </FormField>
            </div>
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Main Point of Contact</CardTitle>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField label="Name" required error={fieldErrors.has("mainContactName")}>
                <Input value={form.mainContactName} onChange={e => update("mainContactName", e.target.value)} placeholder="Full name" className={inputStyles} data-testid="input-main-contact-name" />
              </FormField>
              <FormField label="Position" required error={fieldErrors.has("mainContactPosition")}>
                <Input value={form.mainContactPosition} onChange={e => update("mainContactPosition", e.target.value)} placeholder="e.g., Owner" className={inputStyles} data-testid="input-main-contact-position" />
              </FormField>
              <FormField label="Phone" required error={fieldErrors.has("mainContactPhone")}>
                <Input value={form.mainContactPhone} onChange={e => update("mainContactPhone", e.target.value)} placeholder="(555) 123-4567" className={inputStyles} data-testid="input-main-contact-phone" />
              </FormField>
              <FormField label="Email" required error={fieldErrors.has("mainContactEmail")}>
                <Input type="email" value={form.mainContactEmail} onChange={e => update("mainContactEmail", e.target.value)} placeholder="contact@example.com" className={inputStyles} data-testid="input-main-contact-email" />
              </FormField>
            </div>
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Secondary Contact</CardTitle>
            <CardDescription className="text-neutral-400">Optional backup contact person</CardDescription>
          </CardHeader>
          <CardContent className="pt-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
              <FormField label="Name">
                <Input value={form.secondaryContactName} onChange={e => update("secondaryContactName", e.target.value)} className={inputStyles} data-testid="input-secondary-contact-name" />
              </FormField>
              <FormField label="Position">
                <Input value={form.secondaryContactPosition} onChange={e => update("secondaryContactPosition", e.target.value)} className={inputStyles} data-testid="input-secondary-contact-position" />
              </FormField>
              <FormField label="Phone">
                <Input value={form.secondaryContactPhone} onChange={e => update("secondaryContactPhone", e.target.value)} className={inputStyles} data-testid="input-secondary-contact-phone" />
              </FormField>
              <FormField label="Email">
                <Input type="email" value={form.secondaryContactEmail} onChange={e => update("secondaryContactEmail", e.target.value)} className={inputStyles} data-testid="input-secondary-contact-email" />
              </FormField>
            </div>
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">References</CardTitle>
            <CardDescription className="text-neutral-400">Please provide 2-3 professional references</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 space-y-5">
            <FormField label="References" required error={fieldErrors.has("references")}>
              <Textarea value={form.references} onChange={e => update("references", e.target.value)} placeholder="Name, company, relationship, and contact info for each reference..." rows={4} className={inputStyles} data-testid="input-references" />
            </FormField>
            <FormField label="Reference Phone (primary)" required error={fieldErrors.has("referencePhone")}>
              <Input value={form.referencePhone} onChange={e => update("referencePhone", e.target.value)} placeholder="(555) 123-4567" className={inputStyles} data-testid="input-reference-phone" />
            </FormField>
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Document Uploads <span className="text-red-400 text-sm font-normal">*</span></CardTitle>
            <CardDescription className="text-neutral-400">Upload all required documents (PDF, JPG, PNG — max 20MB each)</CardDescription>
          </CardHeader>
          <CardContent className="pt-6 space-y-3">
            {DOC_FIELDS.map(({ key, label }) => {
              const hasFile = questionnaire && (questionnaire as any)[key];
              const docHasError = !hasFile && fieldErrors.has(key);
              return (
                <div key={key} className={`flex items-center justify-between p-4 bg-neutral-800 rounded-lg border ${docHasError ? "ring-2 ring-red-500 border-red-500" : "border-neutral-700"}`}>
                  <div className="flex items-center gap-3">
                    <FileText className="h-5 w-5 text-neutral-400" />
                    <div>
                      <p className="text-sm font-medium text-white">{label}</p>
                      {hasFile ? (
                        <p className="text-xs text-green-400 font-medium">Uploaded</p>
                      ) : (
                        <p className="text-xs text-neutral-500">Not uploaded</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {hasFile && (
                      <>
                        <Button variant="ghost" size="sm" asChild data-testid={`button-download-${key}`} className="text-neutral-300 hover:text-white">
                          <a href={`/api/partner-questionnaire/download/${key}`} target="_blank" rel="noreferrer">View</a>
                        </Button>
                        <Button variant="ghost" size="sm" onClick={() => deleteDocMutation.mutate(key)} data-testid={`button-delete-${key}`} className="text-red-400 hover:text-red-300 hover:bg-red-950/50">
                          <X className="h-4 w-4" />
                        </Button>
                      </>
                    )}
                    <label className="cursor-pointer">
                      <input
                        type="file"
                        className="hidden"
                        accept=".pdf,.jpg,.jpeg,.png"
                        onChange={e => {
                          const file = e.target.files?.[0];
                          if (file) uploadMutation.mutate({ field: key, file });
                          e.target.value = "";
                        }}
                        data-testid={`input-upload-${key}`}
                      />
                      <span className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors ${uploadMutation.isPending ? "bg-neutral-600 text-neutral-400 cursor-wait" : "bg-neutral-700 hover:bg-neutral-600 text-white cursor-pointer"}`}>
                        {uploadMutation.isPending ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Upload className="h-3.5 w-3.5" />} {uploadMutation.isPending ? "Uploading..." : hasFile ? "Replace" : "Upload"}
                      </span>
                    </label>
                  </div>
                </div>
              );
            })}
          </CardContent>
        </Card>

        <Card className={cardStyles}>
          <CardHeader className="border-b border-neutral-800 pb-4">
            <CardTitle className="text-lg text-white">Partnership Expectations <span className="text-red-400 text-sm font-normal">*</span></CardTitle>
            <CardDescription className="text-neutral-400">What do you expect from this partnership?</CardDescription>
          </CardHeader>
          <CardContent className="pt-6">
            <div className={fieldErrors.has("partnershipExpectations") ? "ring-2 ring-red-500 rounded-md" : ""}>
              <Textarea value={form.partnershipExpectations} onChange={e => update("partnershipExpectations", e.target.value)} placeholder="Describe your expectations, goals, and anything else you'd like us to know..." rows={4} className={inputStyles} data-testid="input-partnership-expectations" />
            </div>
          </CardContent>
        </Card>

        <div className="space-y-2 pb-8">
          {autoSaveStatus && (
            <p className="text-xs text-center text-neutral-400" data-testid="text-autosave-status">
              {autoSaveStatus === "saving" ? "Saving..." : "All changes saved"}
            </p>
          )}
          <div className="flex flex-col sm:flex-row gap-3">
            <Button variant="outline" onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending} className="flex-1 border-neutral-600 text-white hover:bg-neutral-800" data-testid="button-save-draft">
              {saveMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              Save Draft
            </Button>
            <Button onClick={handleSubmit} disabled={submitMutation.isPending} className="flex-1 bg-red-600 hover:bg-red-700 text-white font-semibold" data-testid="button-submit-questionnaire">
              {submitMutation.isPending && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
              {isResubmit ? "Resubmit" : "Submit Questionnaire"}
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}
