import { useState, useEffect } from "react";
import { X } from "lucide-react";
import { useTheme } from "@/context/ThemeContext";
import type { GroceryItem } from "@/stores/groceryStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { FormField, ThemedTextInput } from "@/components/FormField";

interface EditItemModalProps {
  item: GroceryItem | null;
  onDismiss: () => void;
  onSave: (localId: string, updates: { name: string; emoji?: string }) => void;
}

export function EditItemModal({
  item,
  onDismiss,
  onSave,
}: Readonly<EditItemModalProps>) {
  const { colors } = useTheme();

  const [editName, setEditName] = useState("");
  const [editEmoji, setEditEmoji] = useState("");

  useEffect(() => {
    if (item) {
      setEditName(item.name);
      setEditEmoji(item.emoji ?? "");
    }
  }, [item]);

  const handleSave = () => {
    if (!item) return;
    const name = editName.trim();
    if (!name) return;
    onSave(item.localId, { name, emoji: editEmoji || undefined });
  };

  return (
    <BottomSheetModal
      visible={item !== null}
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

      <FormField label="Emoji" style={{ marginBottom: 24 }}>
        <ThemedTextInput
          value={editEmoji}
          onChange={(e) => setEditEmoji(e.target.value)}
          placeholder="🛒"
          style={{ fontSize: 20 }}
        />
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
