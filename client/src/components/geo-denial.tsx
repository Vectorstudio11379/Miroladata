import { Dialog, DialogContent } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import geoDenieImage from "../assets/images/geo-denied.png";

interface GeoDenialDialogProps {
  open: boolean;
  onClose: () => void;
  distance?: number;
}

export function GeoDenialDialog({ open, onClose, distance }: GeoDenialDialogProps) {
  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="bg-zinc-900 border-zinc-800 text-white text-center max-w-sm" data-testid="dialog-geo-denial">
        <div className="flex flex-col items-center gap-4 py-4">
          <img
            src={geoDenieImage}
            alt="Access denied"
            className="w-48 h-48 object-contain rounded-lg animate-pulse"
            data-testid="img-geo-denial"
          />
          <h3 className="text-xl font-bold text-red-500">Uh uh uh!</h3>
          <p className="text-zinc-300 text-sm font-medium">
            You're not at the location!
          </p>
          <p className="text-zinc-400 text-sm">
            You need to be physically on-site at the building to do this. Please try again when you arrive at the location.
          </p>
          {distance !== undefined && (
            <p className="text-xs text-zinc-500">
              You are approximately {distance > 1000 ? `${(distance / 1000).toFixed(1)} km` : `${Math.round(distance)} meters`} away from the building.
            </p>
          )}
          <Button
            variant="outline"
            onClick={onClose}
            className="border-zinc-700 text-zinc-300 hover:bg-zinc-800"
            data-testid="button-geo-denial-close"
          >
            Got it
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
