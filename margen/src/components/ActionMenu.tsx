import React from 'react';
import { View } from 'react-native';
import { RowAction } from './buttons';
import type { IconName } from './Icon';
import { Sheet } from './Sheet';

export interface ActionMenuItem {
  key?: string;
  icon?: IconName;
  label: string;
  description?: string;
  onPress: () => void;
  destructive?: boolean;
  disabled?: boolean;
  trailing?: React.ReactNode;
  testID?: string;
}

export interface ActionMenuProps {
  visible: boolean;
  /** Título visible de la hoja; por defecto "Opciones". */
  title?: string;
  items: ActionMenuItem[];
  onClose: () => void;
  footer?: React.ReactNode;
  scroll?: boolean;
  testID?: string;
}

/** Menú de acciones propio (sin menús nativos): hoja con filas grandes y divisores finos. */
export function ActionMenu({
  visible,
  title = 'Opciones',
  items,
  onClose,
  footer,
  scroll,
  testID,
}: ActionMenuProps) {
  return (
    <Sheet visible={visible} title={title} onClose={onClose} footer={footer} scroll={scroll} testID={testID}>
      <View>
        {items.map((item, index) => (
          <RowAction
            key={item.key ?? `${index}-${item.label}`}
            icon={item.icon}
            label={item.label}
            description={item.description}
            destructive={item.destructive}
            disabled={item.disabled}
            trailing={item.trailing}
            testID={item.testID ?? (testID ? `${testID}-item-${index}` : undefined)}
            hideDivider={index === items.length - 1}
            onPress={() => {
              onClose();
              item.onPress();
            }}
          />
        ))}
      </View>
    </Sheet>
  );
}
