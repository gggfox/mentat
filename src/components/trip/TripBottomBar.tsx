import { Plus } from "@/components/ui/icons";
import type { TripStatus } from "@/stores/groceryStore";
import { Button } from "@/components/ui";
import "./trip.css";

interface TripBottomBarProps {
  tripStatus: TripStatus;
  onAddPress: () => void;
}

export function TripBottomBar({ tripStatus, onAddPress }: Readonly<TripBottomBarProps>) {
  if (tripStatus === "completed") return null;
  return (
    <div className="trip-bar">
      <Button icon={Plus} size="lg" fullWidth onClick={onAddPress}>
        Add item
      </Button>
    </div>
  );
}
