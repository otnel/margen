import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useTheme } from '@/design/theme';
import { Button, IconButton } from '@/components/buttons';
import { Icon } from '@/components/Icon';
import { Sheet } from '@/components/Sheet';
import { deriveSummary } from '@/domain/text';
import type { NoteWithPlacement } from '@/domain/types';
import { searchNotes } from '@/infrastructure/db/repository';
import { appendUniqueResults, searchExcerpt, searchRequestIsCurrent } from './searchPresentation';

const PAGE_SIZE=20;
interface SearchSheetProps {
  visible:boolean; onClose:()=>void; workspaceId:string;
  onPick:(note:NoteWithPlacement)=>void;
  onLocate?:(note:NoteWithPlacement)=>void;
  initialTag?:string;
}
interface Results {
  items:NoteWithPlacement[]; offset:number; hasMore:boolean;
  loading:boolean; searched:boolean; error:string|null;
  /** Consulta a la que pertenecen los elementos visibles (para no mezclar extractos). */
  itemsQuery:string;
}
const emptyResults=():Results=>({items:[],offset:0,hasMore:false,loading:false,searched:false,error:null,itemsQuery:''});

export function SearchSheet(props:SearchSheetProps) {
  if (!props.visible) return null;
  return <SearchSheetInner key={props.workspaceId} {...props} />;
}
function SearchSheetInner({onClose,workspaceId,onPick,onLocate,initialTag}:SearchSheetProps) {
  const theme=useTheme(), c=theme.colors;
  const [query,setQuery]=useState(initialTag ?? '');
  const [results,setResults]=useState<Results>(() => ({ ...emptyResults(), loading: !!initialTag }));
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
      setResults(prev=>({
        items:appendUniqueResults(append?prev.items:[],page.items),
        offset:offset+page.items.length,hasMore:page.hasMore&&page.items.length>0,
        searched:true,loading:false,error:null,
        itemsQuery:append?prev.itemsQuery:text,
      }));
    } catch(error) {
      if(!searchRequestIsCurrent(request,requestRef.current))return;
      failedPageRef.current={text,offset,append};
      const message=error instanceof Error?error.message:'No se pudo buscar.';
      setResults(prev=>{
        // Un error al paginar conserva lo ya cargado; un error de consulta nueva no muestra resultados viejos.
        const keep=append||prev.itemsQuery===text;
        return {
          items:keep?prev.items:[],offset:keep?prev.offset:0,hasMore:keep?prev.hasMore:false,
          searched:keep?prev.searched:false,loading:false,error:message,
          itemsQuery:keep?prev.itemsQuery:'',
        };
      });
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
      setResults(emptyResults());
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
      {query.length>0?<IconButton icon="close" label="Borrar búsqueda" iconSize={18} onPress={()=>changeQuery('')}/>:null}
    </View>
    {!trimmedQuery?<Text style={[theme.typography.metadata,{color:c.muted}]}>Escribe # seguido del nombre para buscar una etiqueta exacta.</Text>:null}
    {results.error?<View accessibilityLiveRegion="polite" style={styles.message}>
      <Text style={[theme.typography.metadata,{color:c.danger}]}>{results.error}</Text>
      <Button label="Reintentar" variant="ghost" onPress={retrySearch}/>
    </View>:null}
    {results.loading&&!results.items.length?<View style={styles.message} accessibilityLiveRegion="polite">
      <ActivityIndicator color={c.muted}/><Text style={[theme.typography.metadata,{color:c.muted}]}>Buscando…</Text>
    </View>:null}
    {!results.loading&&!results.error&&results.searched&&!results.items.length&&results.itemsQuery===trimmedQuery?<View style={styles.message} accessibilityLiveRegion="polite">
      <Text style={[theme.typography.label,{color:c.text}]}>No se encontraron notas</Text>
      <Text style={[theme.typography.metadata,{color:c.muted}]}>Prueba con otra palabra o una consulta más corta.</Text>
    </View>:null}
    {results.items.length>0?<View>
      <Text accessibilityLiveRegion="polite" style={[theme.typography.caption,{color:c.muted,marginBottom:4}]}>{stale?'Buscando…':`${results.items.length} ${results.hasMore?'resultados cargados':results.items.length===1?'resultado':'resultados'}`}</Text>
      {results.items.map(note=>{
        const summary=deriveSummary(note.body);
        const excerpt=searchExcerpt(note.body,results.itemsQuery);
        return <View key={note.id} style={[styles.result,{borderBottomColor:c.divider,opacity:stale?0.55:1}]}>
          <Pressable accessibilityRole="button" accessibilityState={{disabled:stale}} accessibilityLabel={`Abrir ${summary.title}. ${excerpt}`} disabled={stale} onPress={()=>onPick(note)}
            style={({pressed})=>[styles.resultMain,{backgroundColor:pressed?c.subtle:'transparent'}]}>
            <Text numberOfLines={2} style={[theme.typography.noteBody,{fontWeight:'600',color:c.text}]}>{summary.title}</Text>
            {excerpt&&excerpt!==summary.title?<Text numberOfLines={3} style={[theme.typography.metadata,{color:c.muted,lineHeight:20}]}>{excerpt}</Text>:null}
          </Pressable>
          {onLocate ? <Button label="Localizar" variant="ghost" disabled={stale} onPress={()=>onLocate(note)}/> : null}
        </View>;
      })}
    </View>:null}
    {results.hasMore&&!results.error?<Button label={stale?'Buscando…':results.loading?'Cargando…':'Cargar más resultados'} variant="secondary" disabled={results.loading||stale} loading={results.loading&&!stale} onPress={loadMore}/>:null}
  </Sheet>;
}
const styles=StyleSheet.create({
  field:{flexDirection:'row',alignItems:'center',borderWidth:1,borderRadius:8,paddingLeft:12,paddingRight:4,minHeight:48,gap:8},
  leadingIcon:{width:20,height:20,alignItems:'center',justifyContent:'center'},
  input:{flex:1,minWidth:0,minHeight:48,paddingVertical:10,paddingHorizontal:0},
  message:{alignItems:'center',gap:8,paddingVertical:20},
  result:{flexDirection:'row',alignItems:'center',borderBottomWidth:StyleSheet.hairlineWidth,gap:8},
  resultMain:{flex:1,minWidth:0,minHeight:52,paddingVertical:12,gap:4,borderRadius:6},
});
