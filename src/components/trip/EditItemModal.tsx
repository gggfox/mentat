import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { GroceryItem, PricingType } from "@/stores/groceryStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { SegmentedControl } from "@/components/SegmentedControl";
import { FormField, ThemedTextInput } from "@/components/FormField";
import { QuantityControl } from "@/components/QuantityControl";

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
    tripItemLocalId: string
  ) => void;
}

export function EditItemModal({
  editing,
  onDismiss,
  onSave,
}: Readonly<EditItemModalProps>) {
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
      editing.tripItemLocalId
    );
  };

  const isWeight = editPricingType === "weight";
  const step = isWeight ? 0.1 : 1;

  return (
    <BottomSheetModal
      visible={editing !== null}
      onDismiss={onDismiss}
      position="center"
    >
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <span style={{ fontSize: 18, fontWeight: 700, color: colors.text }}>
          Edit Item
        </span>
        <button onClick={onDismiss} style={{ display: "flex" }}>
          <X size={24} color={colors.textSecondary} />
        </button>
      </div>

      <FormField label="Name" required style={{ marginBottom: 16 }}>
        <ThemedTextInput
          value={editName}
          onChange={(e) => setEditName(e.target.value)}
          placeholder="Item name"
          autoFocus
        />
      </FormField>

      <FormField label="Emoji" style={{ marginBottom: 16 }}>
        <ThemedTextInput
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
        <ThemedTextInput
          value={editUnit}
          onChange={(e) => setEditUnit(e.target.value)}
          placeholder="each, lb, kg..."
        />
      </FormField>

      <FormField
        label={isWeight ? `Weight (${editUnit})` : `Quantity (${editUnit})`}
        style={{ marginBottom: 24 }}
      >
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
        <button
          onClick={onDismiss}
          style={{
            flex: 1,
            padding: "14px 0",
            borderRadius: 12,
            textAlign: "center",
            border: `1px solid ${colors.border}`,
            fontSize: 16,
            fontWeight: 600,
            color: colors.textSecondary,
          }}
        >
          Cancel
        </button>
        <button
          onClick={handleSave}
          style={{
            flex: 1,
            padding: "14px 0",
            borderRadius: 12,
            textAlign: "center",
            background: editName.trim() ? colors.accent : colors.disabled,
            fontSize: 16,
            fontWeight: 700,
            color: colors.iconOnAccent,
          }}
        >
          Save
        </button>
      </div>
    </BottomSheetModal>
  );
}
