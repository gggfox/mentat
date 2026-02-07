import React from "react";
import {
  Text,
  TextInput,
  View,
  type TextInputProps,
  type ViewStyle,
} from "react-native";
import { useTheme } from "@/context/ThemeContext";

// ---------------------------------------------------------------------------
// FormField -- label + children wrapper
// ---------------------------------------------------------------------------

interface FormFieldProps {
  label: string;
  required?: boolean;
  style?: ViewStyle;
  children: React.ReactNode;
}

export function FormField({ label, required, style, children }: Readonly<FormFieldProps>) {
  const { colors } = useTheme();

  return (
    <View style={style}>
      <Text
        style={{
          fontSize: 13,
          fontWeight: "600",
          color: colors.textSecondary,
          marginBottom: 6,
          textTransform: "uppercase",
          letterSpacing: 0.5,
        }}
      >
        {label}
        {required ? " *" : ""}
      </Text>
      {children}
    </View>
  );
}

// ---------------------------------------------------------------------------
// ThemedTextInput -- styled TextInput that reads from ThemeContext
// ---------------------------------------------------------------------------

type ThemedTextInputProps = Omit<TextInputProps, "placeholderTextColor"> & {
  /** Extra styles merged onto the default input styling */
  inputStyle?: TextInputProps["style"];
};

export function ThemedTextInput({ inputStyle, style, ...rest }: ThemedTextInputProps) {
  const { colors } = useTheme();

  return (
    <TextInput
      placeholderTextColor={colors.disabled}
      {...rest}
      style={[
        {
          backgroundColor: colors.background,
          borderRadius: 10,
          padding: 12,
          fontSize: 16,
          color: colors.text,
          borderWidth: 1,
          borderColor: colors.border,
        },
        inputStyle,
        style,
      ]}
    />
  );
}
