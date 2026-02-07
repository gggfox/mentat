import React from "react";
import {
  Modal,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/context/ThemeContext";

interface BottomSheetModalProps {
  visible: boolean;
  onDismiss: () => void;
  position?: "center" | "bottom";
  animationType?: "fade" | "slide" | "none";
  children: React.ReactNode;
}

export function BottomSheetModal({
  visible,
  onDismiss,
  position = "bottom",
  animationType = position === "bottom" ? "slide" : "fade",
  children,
}: Readonly<BottomSheetModalProps>) {
  const { colors } = useTheme();

  const backdropStyle: ViewStyle =
    position === "center"
      ? { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "center", padding: 24 }
      : { flex: 1, backgroundColor: "rgba(0,0,0,0.5)", justifyContent: "flex-end" };

  const contentStyle: ViewStyle =
    position === "center"
      ? { backgroundColor: colors.card, borderRadius: 16, padding: 24 }
      : {
          backgroundColor: colors.card,
          borderTopLeftRadius: 20,
          borderTopRightRadius: 20,
          maxHeight: "80%",
          minHeight: 400,
        };

  return (
    <Modal visible={visible} transparent animationType={animationType}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : undefined}
        style={{ flex: 1 }}
      >
        <Pressable onPress={onDismiss} style={backdropStyle}>
          <Pressable onPress={() => {}} style={contentStyle}>
            {children}
          </Pressable>
        </Pressable>
      </KeyboardAvoidingView>
    </Modal>
  );
}
