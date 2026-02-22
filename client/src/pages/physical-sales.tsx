import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ShoppingBag } from "lucide-react";

export default function PhysicalSalesPage() {
  return (
    <div className="p-6">
      <div className="flex items-center gap-3 mb-6">
        <ShoppingBag className="w-6 h-6 text-primary" />
        <h1 className="text-2xl font-bold" data-testid="text-physical-sales-title">Physical Sales</h1>
      </div>
      <Card>
        <CardHeader>
          <CardTitle>Coming Soon</CardTitle>
        </CardHeader>
        <CardContent>
          <p className="text-muted-foreground" data-testid="text-physical-sales-placeholder">
            The Physical Sales module is under development. Check back soon for updates.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
