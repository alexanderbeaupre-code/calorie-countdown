import { Pressable, Text } from 'react-native';

import { C } from './theme';

/** A small × in a pill's corner, for pills you added yourself. Built-in ones have none. */
export function RemoveBadge({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable onPress={(e) => { e.stopPropagation?.(); onPress(); }} accessibilityRole="button" accessibilityLabel={`Remove ${label}`} hitSlop={6}
      style={{ position: 'absolute', top: 3, right: 2, width: 18, height: 18, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }}>
      <Text style={{ color: C.dim, fontSize: 14, lineHeight: 16 }}>×</Text>
    </Pressable>
  );
}
