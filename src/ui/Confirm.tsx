/** A small centred confirm popup: title, one line of detail, Cancel and a confirm button. */
import { Modal, Pressable, Text, View } from 'react-native';

import { Button, type Tone } from './Button';
import { C, F, s } from './theme';

export function Confirm({ open, title, body, confirm, tone, onConfirm, onCancel }: {
  open: boolean; title: string; body: string; confirm: string; tone?: Tone; onConfirm: () => void; onCancel: () => void;
}) {
  return (
    <Modal visible={open} transparent animationType="fade" onRequestClose={onCancel}>
      <Pressable onPress={onCancel} accessibilityLabel="Cancel" style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.6)', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
        <Pressable onPress={() => {}} accessibilityRole="alert"
          style={{ width: '100%', maxWidth: 420, backgroundColor: C.panel, borderRadius: 16, borderWidth: 1, borderColor: C.line, padding: 18, gap: 12 }}>
          <Text style={{ fontFamily: F.digits, fontSize: 18, color: C.ink }}>{title}</Text>
          <Text style={[s.dim, { color: C.ink, lineHeight: 20 }]}>{body}</Text>
          <Button label={confirm} primary tone={tone} onPress={onConfirm} />
          <Button label="Cancel" onPress={onCancel} />
        </Pressable>
      </Pressable>
    </Modal>
  );
}
