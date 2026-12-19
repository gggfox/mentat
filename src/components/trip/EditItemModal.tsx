import { useState, useEffect } from "react";
import { Trash2, X } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { GroceryItem, PricingType } from "@/stores/groceryStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { SegmentedControl } from "@/components/SegmentedControl";
import { FormField } from "@/components/FormField";
import { QuantityControl } from "@/components/QuantityControl";
import { Button, IconButton, Input } from "@/components/ui";

export interface EditingContext {
  item: GroceryItem;
  tripItemLocalId: string;
  quantity: number;
}

interface EditItemModalProps {
  editing: EditingContext | null;
  onDismiss: () => void;
  onSave: (
    itemLocalId: string,
    updates: { name: string; emoji?: string; quantity: number; pricingType: PricingType; unit: string },
    tripItemLocalId: string,
  ) => void;
  onRemove: (tripItemLocalId: string, name: string) => void;
}

export function EditItemModal({ editing, onDismiss, onSave, onRemove }: Readonly<EditItemModalProps>) {
  const { colors } = useTheme();

  const [editName, setEditName] = useState("");
  const [editEmoji, setEditEmoji] = useState("");
  const [editQuantity, setEditQuantity] = useState(1);
  const [editPricingType, setEditPricingType] = useState<PricingType>("unit");
  const [editUnit, setEditUnit] = useState("each");

  useEffect(() => {
    if (editing) {
      setEditName(editing.item.name);
      setEditEmoji(editing.item.emoji ?? "");
      setEditQuantity(editing.quantity);
      setEditPricingType(editing.item.pricingType);
      setEditUnit(editing.item.unit);
    }
  }, [editing]);

  const handleSave = () => {
    if (!editing) return;
    const name = editName.trim();
    if (!name) return;
    onSave(
      editing.item.localId,
      { name, emoji: editEmoji || undefined, quantity: editQuantity, pricingType: editPricingType, unit: editUnit },
      editing.tripItemLocalId,
    );
  };

  const isWeight = editPricingType === "weight";
  const step = isWeight ? 0.1 : 1;

  return (
    <BottomSheetModal visible={editing !== null} onDismiss={onDismiss} position="center">
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 700, color: colors.text }}>Edit Item</span>
        <IconButton icon={X} label="Close" size={24} onClick={onDismiss} />
      </div>

      <FormField label="Name" required style={{ marginBottom: 16 }}>
        <Input
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          placeholder="Item name"
          autoFocus
          aria-describedby="edit-name-note"
        />
        <p id="edit-name-note" style={{ fontSize: 13, color: colors.textSecondary, marginTop: 6 }}>
          A new name changes this item in all trips.
        </p>
      </FormField>

      <FormField label="Emoji" style={{ marginBottom: 16 }}>
        <Input
          value={editEmoji}
          onChange={(e) => setEditEmoji(e.target.value)}
          placeholder="🛒"
          style={{ fontSize: 20 }}
        />
      </FormField>

      <FormField label="Pricing Type" style={{ marginBottom: 16 }}>
        <SegmentedControl<PricingType>
          options={[
            { value: "unit", label: "Per Unit" },
            { value: "weight", label: "By Weight" },
          ]}
          value={editPricingType}
          onChange={(pt) => {
            setEditPricingType(pt);
            setEditUnit(pt === "unit" ? "each" : "kg");
          }}
        />
      </FormField>

      <FormField label="Unit" style={{ marginBottom: 16 }}>
        <Input value={editUnit} onChange={(e) => setEditUnit(e.target.value)} placeholder="each, lb, kg..." />
      </FormField>

      <FormField label={isWeight ? `Weight (${editUnit})` : `Quantity (${editUnit})`} style={{ marginBottom: 24 }}>
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            padding: "8px 0",
          }}
        >
          <QuantityControl
            value={editQuantity}
            onChange={(v) => setEditQuantity(Math.round(v * 10) / 10)}
            step={step}
            min={isWeight ? 0.1 : 1}
            formatValue={(v) => (isWeight ? v.toFixed(1) : String(v))}
          />
        </div>
      </FormField>

      <div style={{ display: "flex", gap: 12 }}>
        <Button variant="outline" size="lg" fullWidth onClick={onDismiss}>
          Cancel
        </Button>
        <Button size="lg" fullWidth onClick={handleSave} disabled={!editName.trim()}>
          Save
        </Button>
      </div>

      <Button
        variant="outline"
        size="lg"
        fullWidth
        icon={Trash2}
        className="trip-remove-button"
        onClick={() => editing && onRemove(editing.tripItemLocalId, editing.item.name)}
      >
        Remove from trip
      </Button>
    </BottomSheetModal>
  );
}
