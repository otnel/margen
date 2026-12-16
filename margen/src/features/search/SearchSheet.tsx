import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { radius, touchTarget, touchTargetAndroid } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { useAnnounceChange } from '@/hooks/useAnnounce';
import { deriveSummary } from '@/domain/text';
import type { NoteWithPlacement } from '@/domain/types';
import { searchNotes } from '@/infrastructure/db/repository';
import {
  applySearchFailure,
  applySearchPage,
  emptySearchResults,
  formatSearchResultCount,
  searchExcerpt,
  searchRequestIsCurrent,
  type SearchResultsState,
} from './searchPresentation';

const PAGE_SIZE=20;
const minimumTarget=Platform.OS==='android'?touchTargetAndroid:touchTarget;

interface SearchSheetProps {
  visible:boolean; onClose:()=>void; workspaceId:string;
  onPick:(note:NoteWithPlacement)=>void;
  onLocate?:(note:NoteWithPlacement)=>void;
  initialTag?:string;
}
type Results = SearchResultsState<NoteWithPlacement>;

interface ResultRowProps {
  note:NoteWithPlacement;
  title:string;
  excerpt:string;
  stale:boolean;
  onPick:(note:NoteWithPlacement)=>void;
  onLocate?:(note:NoteWithPlacement)=>void;
}

/** Fila memoizada: título y extracto se calculan una vez por elemento y consulta. */
const ResultRow=React.memo(function ResultRow({note,title,excerpt,stale,onPick,onLocate}:ResultRowProps) {
  const theme=useTheme(), c=theme.colors;
  const showExcerpt=!!excerpt&&excerpt!==title;
  const label=showExcerpt?`Abrir ${title}. ${excerpt}`:`Abrir ${title}`;
  return <View style={[styles.result,{borderBottomColor:c.divider}]}>
    <Pressable accessibilityRole="button" accessibilityState={{disabled:stale}} accessibilityLabel={label} disabled={stale}
      onPress={()=>onPick(note)} android_ripple={stale?undefined:{color:c.subtle}}
      style={({pressed})=>[styles.resultMain,{backgroundColor:pressed&&!stale?c.subtle:'transparent'}]}>
      <Text numberOfLines={3} style={[theme.typography.searchTitle,{color:stale?c.muted:c.text}]}>{title}</Text>
      {showExcerpt?<Text numberOfLines={3} style={[theme.typography.metadata,{color:c.muted}]}>{excerpt}</Text>:null}
    </Pressable>
    {onLocate?<Pressable accessibilityRole="button" accessibilityState={{disabled:stale}}
      accessibilityLabel={`Localizar ${title} en el lienzo`} disabled={stale} onPress={()=>onLocate(note)}
      android_ripple={stale?undefined:{color:c.subtle}}
      style={({pressed})=>[styles.locate,{backgroundColor:pressed&&!stale?c.subtle:'transparent'}]}>
      <Text numberOfLines={2} style={[theme.typography.label,styles.locateLabel,{color:stale?c.disabledText:c.accent}]}>Localizar</Text>
    </Pressable>:null}
  </View>;
});

export function SearchSheet(props:SearchSheetProps) {
  if (!props.visible) return null;
  return <SearchSheetInner key={props.workspaceId} {...props} />;
}
function SearchSheetInner({onClose,workspaceId,onPick,onLocate,initialTag}:SearchSheetProps) {
  const theme=useTheme(), c=theme.colors;
  const [query,setQuery]=useState(initialTag ?? '');
  const [results,setResults]=useState<Results>(() => ({ ...emptySearchResults<NoteWithPlacement>(), loading: !!initialTag }));
  const requestRef=useRef(0);
  const timerRef=useRef<ReturnType<typeof setTimeout>|null>(null);
  const loadingRef=useRef(false);
  const failedPageRef=useRef<{text:string;offset:number;append:boolean}|null>(null);
  useEffect(()=>()=>{requestRef.current++;if(timerRef.current)clearTimeout(timerRef.current);},[]);

  const runSearch=useCallback(async(text:string,offset:number,append:boolean,request:number)=>{
    if(!searchRequestIsCurrent(request,requestRef.current))return;
    try {
      const page=await searchNotes(workspaceId,text,PAGE_SIZE,offset);
      if(!searchRequestIsCurrent(request,requestRef.current))return;
      failedPageRef.current=null;
      setResults(prev=>applySearchPage(prev,page,text,offset,append));
    } catch(error) {
      if(!searchRequestIsCurrent(request,requestRef.current))return;
      failedPageRef.current={text,offset,append};
      const message=error instanceof Error?error.message:'No se pudo buscar.';
      // Un error al paginar conserva lo ya cargado; un error de consulta nueva no muestra resultados viejos.
      setResults(prev=>applySearchFailure(prev,text,append,message));
    } finally {
      if(searchRequestIsCurrent(request,requestRef.current))loadingRef.current=false;
    }
  },[workspaceId]);

  const changeQuery=useCallback((text:string,immediate=false)=>{
    // Invalidate synchronously, even during the debounce window.
    const request=++requestRef.current;
    if(timerRef.current)clearTimeout(timerRef.current);
    timerRef.current=null;
    failedPageRef.current=null;
    setQuery(text);
    const trimmed=text.trim();
    if(!trimmed){
      loadingRef.current=false;
      setResults(emptySearchResults<NoteWithPlacement>());
      return;
    }
    loadingRef.current=true;
    // Mantener los resultados visibles mientras llega la consulta nueva evita parpadeos y saltos de altura.
    setResults(prev=>({...prev,loading:true,error:null}));
    if(immediate)void runSearch(trimmed,0,false,request);
    else timerRef.current=setTimeout(()=>{
      timerRef.current=null;
      void runSearch(trimmed,0,false,request);
    },220);
  },[runSearch]);

  useEffect(() => {
    if (initialTag) void runSearch(initialTag, 0, false, ++requestRef.current);
  }, [initialTag, runSearch]);

  const retrySearch=()=>{
    if(loadingRef.current)return;
    const failed=failedPageRef.current;
    if(!failed || failed.text!==query.trim()) {changeQuery(query,true);return;}
    loadingRef.current=true;
    const request=++requestRef.current;
    setResults(prev=>({...prev,loading:true,error:null}));
    void runSearch(failed.text,failed.offset,failed.append,request);
  };

  const loadMore=()=>{
    const trimmed=query.trim();
    if(loadingRef.current||results.error||!results.hasMore||!trimmed||results.itemsQuery!==trimmed)return;
    loadingRef.current=true;
    const request=++requestRef.current;
    setResults(prev=>({...prev,loading:true,error:null}));
    void runSearch(trimmed,results.offset,true,request);
  };

  const trimmedQuery=query.trim();
  const stale=results.loading&&results.itemsQuery!==trimmedQuery;
  const rows=useMemo(()=>results.items.map(note=>{
    const summary=deriveSummary(note.body);
    return { note, title:summary.title, excerpt:searchExcerpt(note.body,results.itemsQuery) };
  }),[results.items,results.itemsQuery]);
  const countLabel=stale?'Buscando…':formatSearchResultCount(results.items.length,results.hasMore);
  const showEmpty=!results.loading&&!results.error&&results.searched&&!results.items.length&&results.itemsQuery===trimmedQuery;
  const announcement=results.error
    ? results.error
    : !results.loading&&rows.length>0
      ? countLabel
      : showEmpty
        ? 'No se encontraron notas'
        : null;
  useAnnounceChange(announcement);

  return <Sheet visible title="Buscar notas" onClose={onClose} testID="search-sheet">
    <View style={[styles.field,{backgroundColor:c.subtle,borderColor:c.controlBorder}]}>
      <View style={styles.leadingIcon}>
        {results.loading?<ActivityIndicator size="small" color={c.muted}/>:<Icon name="search" size={20} color={c.muted}/>}
      </View>
      <TextInput value={query} onChangeText={text=>changeQuery(text)} autoFocus={!initialTag}
        placeholder="Palabras o #etiqueta" placeholderTextColor={c.muted}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search"
        onSubmitEditing={()=>changeQuery(query,true)} accessibilityLabel="Buscar notas en este espacio"
        testID="search-query" style={[theme.typography.noteBody,styles.input,{color:c.text}]}/>
      {query.length>0?<IconButton icon="close" label="Limpiar búsqueda" iconSize={18} onPress={()=>changeQuery('')} testID="search-clear"/>:null}
    </View>
    {!trimmedQuery?<Text style={[theme.typography.metadata,{color:c.muted}]}>Escribe # seguido del nombre para buscar una etiqueta exacta.</Text>:null}
    {results.error?<View accessibilityLiveRegion="polite" style={styles.message}>
      <Text style={[theme.typography.metadata,{color:c.danger}]}>{results.error}</Text>
      <Button label="Reintentar" variant="ghost" onPress={retrySearch}/>
    </View>:null}
    {results.loading&&!results.items.length?<View style={styles.message} accessibilityLiveRegion="polite">
      <ActivityIndicator color={c.muted}/><Text style={[theme.typography.metadata,{color:c.muted}]}>Buscando…</Text>
    </View>:null}
    {showEmpty?<View style={styles.message} accessibilityLiveRegion="polite">
      <Text style={[theme.typography.label,{color:c.text}]}>No se encontraron notas</Text>
      <Text style={[theme.typography.metadata,{color:c.muted}]}>Prueba con otra palabra o una consulta más corta.</Text>
    </View>:null}
    {rows.length>0?<View>
      <Text accessibilityLiveRegion="polite" testID="search-count" style={[theme.typography.caption,{color:c.muted,marginBottom:4}]}>{countLabel}</Text>
      {rows.map(row=><ResultRow key={row.note.id} note={row.note} title={row.title} excerpt={row.excerpt} stale={stale} onPick={onPick} onLocate={onLocate}/>)}
    </View>:null}
    {results.hasMore&&!results.error?<Button label={stale?'Buscando…':results.loading?'Cargando…':'Cargar más resultados'} variant="secondary" disabled={results.loading||stale} loading={results.loading&&!stale} onPress={loadMore}/>:null}
  </Sheet>;
}
const styles=StyleSheet.create({
  field:{flexDirection:'row',alignItems:'center',borderWidth:1,borderRadius:radius.control,paddingLeft:12,paddingRight:4,minHeight:48,gap:8},
  leadingIcon:{width:20,height:20,alignItems:'center',justifyContent:'center'},
  input:{flex:1,minWidth:0,minHeight:48,paddingVertical:10,paddingHorizontal:0},
  message:{alignItems:'center',gap:8,paddingVertical:20},
  result:{flexDirection:'row',alignItems:'center',borderBottomWidth:StyleSheet.hairlineWidth,gap:8},
  resultMain:{flex:1,minWidth:0,minHeight:Math.max(52,minimumTarget),paddingVertical:12,gap:4,borderRadius:radius.sm},
  locate:{minHeight:minimumTarget,minWidth:minimumTarget,paddingHorizontal:12,alignItems:'center',justifyContent:'center',borderRadius:radius.control},
  locateLabel:{textAlign:'center'},
});
