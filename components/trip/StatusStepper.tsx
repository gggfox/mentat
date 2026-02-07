import { Text, View, Pressable } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useTheme } from "@/context/ThemeContext";
import type { TripStatus } from "@/stores/groceryStore";
import { STATUS_STEPS, STATUS_CONFIG } from "@/constants/TripStatus";

interface StatusStepperProps {
  currentStatus: TripStatus;
  onStatusChange: (status: TripStatus) => void;
}

export function StatusStepper({
  currentStatus,
  onStatusChange,
}: Readonly<StatusStepperProps>) {
  const { colors } = useTheme();

  return (
    <View style={{ flexDirection: "row", gap: 8 }}>
      {STATUS_STEPS.map((s) => {
        const cfg = STATUS_CONFIG[s];
        const isActive = currentStatus === s;
        return (
          <Pressable
            key={s}
            onPress={() => onStatusChange(s)}
            style={{
              flex: 1,
              flexDirection: "row",
              alignItems: "center",
              justifyContent: "center",
              paddingVertical: 8,
              borderRadius: 10,
              backgroundColor: isActive ? cfg.color + "20" : "transparent",
              borderWidth: 1,
              borderColor: isActive ? cfg.color : colors.border,
              gap: 4,
            }}
          >
            <Ionicons
              name={cfg.icon as any}
              size={14}
              color={isActive ? cfg.color : colors.disabled}
            />
            <Text
              style={{
                fontSize: 12,
                fontWeight: "700",
                color: isActive ? cfg.color : colors.disabled,
              }}
            >
              {cfg.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
