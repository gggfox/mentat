import { useState, useEffect } from "react";
import { Text, View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import type { GroceryItem } from "@/stores/groceryStore";
import { BottomSheetModal } from "@/components/BottomSheetModal";
import { FormField, ThemedTextInput } from "@/components/FormField";

// ---------------------------------------------------------------------------
// Props
// ---------------------------------------------------------------------------

interface EditItemModalProps {
  item: GroceryItem | null;
  onDismiss: () => void;
  onSave: (localId: string, updates: { name: string; emoji?: string }) => void;
}

// ---------------------------------------------------------------------------
// EditItemModal
// ---------------------------------------------------------------------------

export function EditItemModal({
  item,
  onDismiss,
  onSave,
}: Readonly<EditItemModalProps>) {
  const { colors } = useTheme();

  const [editName, setEditName] = useState("");
  const [editEmoji, setEditEmoji] = useState("");

  // Sync local state when the item changes (modal opens with a different item)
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
      <View
        style={{
          flexDirection: "row",
          justifyContent: "space-between",
          alignItems: "center",
          marginBottom: 20,
        }}
      >
        <Text
          style={{ fontSize: 18, fontWeight: "700", color: colors.text }}
        >
          Edit Item
        </Text>
        <Pressable onPress={onDismiss}>
          <Ionicons name="close" size={24} color={colors.textSecondary} />
        </Pressable>
      </View>

      {/* Name */}
      <FormField label="Name" required style={{ marginBottom: 16 }}>
        <ThemedTextInput
          value={editName}
          onChangeText={setEditName}
          placeholder="Item name"
          autoFocus
        />
      </FormField>

      {/* Emoji */}
      <FormField label="Emoji" style={{ marginBottom: 24 }}>
        <ThemedTextInput
          value={editEmoji}
          onChangeText={setEditEmoji}
          placeholder="🛒"
          style={{ fontSize: 20 }}
        />
      </FormField>

      {/* Action buttons */}
      <View style={{ flexDirection: "row", gap: 12 }}>
        <Pressable
          onPress={onDismiss}
          style={{
            flex: 1,
            paddingVertical: 14,
            borderRadius: 12,
            alignItems: "center",
            borderWidth: 1,
            borderColor: colors.border,
          }}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: "600",
              color: colors.textSecondary,
            }}
          >
            Cancel
          </Text>
        </Pressable>
        <Pressable
          onPress={handleSave}
          style={{
            flex: 1,
            paddingVertical: 14,
            borderRadius: 12,
            alignItems: "center",
            backgroundColor: editName.trim()
              ? colors.accent
              : colors.disabled,
          }}
        >
          <Text
            style={{
              fontSize: 16,
              fontWeight: "700",
              color: colors.iconOnAccent,
            }}
          >
            Save
          </Text>
        </Pressable>
      </View>
    </BottomSheetModal>
  );
}
