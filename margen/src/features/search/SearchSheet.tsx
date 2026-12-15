import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, RowAction } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { TextField } from '@/components/TextField';
import { deriveSummary, truncate } from '@/domain/text';
import type { NoteWithPlacement } from '@/domain/types';
import { searchNotes } from '@/infrastructure/db/repository';
import { relativeToUri } from '@/infrastructure/files/fileStore';

const PAGE_SIZE = 20;

interface SearchSheetProps {
  visible: boolean;
  onClose: () => void;
  workspaceId: string;
  onPick: (note: NoteWithPlacement) => void;
}

export function SearchSheet(props: SearchSheetProps) {
  if (!props.visible) return null;
  return <SearchSheetInner {...props} />;
}

function SearchSheetInner({ onClose, workspaceId, onPick }: SearchSheetProps) {
  const theme = useTheme();
  const c = theme.colors;
  const [query, setQuery] = useState('');
  const [items, setItems] = useState<NoteWithPlacement[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  const runSearch = useCallback(async (text: string, offset: number, append: boolean) => {
    const requestId = ++requestRef.current;
    const trimmed = text.trim();
    if (!trimmed) {
      setItems([]);
      setHasMore(false);
      setSearched(false);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const page = await searchNotes(workspaceId, trimmed, PAGE_SIZE, offset);
      if (requestId !== requestRef.current) return;
      const hydrated = page.items.map((n) => (n.imageUri ? { ...n, imageUri: relativeToUri(n.imageUri) } : n));
      setItems((prev) => (append ? [...prev, ...hydrated] : hydrated));
      setHasMore(page.hasMore);
      setSearched(true);
    } catch (e) {
      if (requestId !== requestRef.current) return;
      setError(e instanceof Error ? e.message : 'No se pudo buscar.');
    } finally {
      if (requestId === requestRef.current) setLoading(false);
    }
  }, [workspaceId]);

  useEffect(() => {
    const handle = setTimeout(() => {
      void runSearch(query, 0, false);
    }, query.trim() ? 220 : 0);
    return () => clearTimeout(handle);
  }, [query, runSearch]);

  return (
    <Sheet visible title="Buscar" onClose={onClose} testID="search-sheet">
      <TextField
        placeholder="Buscar en este espacio"
        value={query}
        onChangeText={setQuery}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel="Buscar notas en este espacio"
      />
      {error ? <Text style={[theme.typography.metadata, { color: c.danger }]}>{error}</Text> : null}
      {loading && items.length === 0 ? (
        <View style={styles.center}><ActivityIndicator color={c.muted} /><Text style={[theme.typography.metadata, { color: c.muted, marginTop: 8 }]}>Buscando…</Text></View>
      ) : null}
      {!loading && searched && items.length === 0 ? (
        <Text style={[theme.typography.metadata, { color: c.muted }]}>Sin resultados en este espacio.</Text>
      ) : null}
      {items.length > 0 ? (
        <View>
          {items.map((n) => {
            const s = deriveSummary(n.body);
            return (
              <RowAction
                key={n.id}
                label={s.title}
                description={s.excerpt ? truncate(s.excerpt, 110) : 'Sin texto adicional'}
                onPress={() => onPick(n)}
                trailing={<Icon name="chevron-right" size={18} color={c.muted} />}
              />
            );
          })}
        </View>
      ) : null}
      {hasMore ? (
        <Button
          label={loading ? 'Cargando…' : 'Cargar más resultados'}
          variant="secondary"
          disabled={loading}
          loading={loading}
          onPress={() => runSearch(query, items.length, true)}
        />
      ) : null}
    </Sheet>
  );
}

const styles = StyleSheet.create({
  center: { alignItems: 'center', paddingVertical: 20 },
});
