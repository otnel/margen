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
  onLocate:(note:NoteWithPlacement)=>void;
}
interface Results {
  items:NoteWithPlacement[]; offset:number; hasMore:boolean;
  loading:boolean; searched:boolean; error:string|null;
}
const emptyResults=():Results=>({items:[],offset:0,hasMore:false,loading:false,searched:false,error:null});

export function SearchSheet(props:SearchSheetProps) {
  if (!props.visible) return null;
  return <SearchSheetInner key={props.workspaceId} {...props} />;
}
function SearchSheetInner({onClose,workspaceId,onPick,onLocate}:SearchSheetProps) {
  const theme=useTheme(), c=theme.colors;
  const [query,setQuery]=useState('');
  const [results,setResults]=useState<Results>(emptyResults);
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
      }));
    } catch(error) {
      if(!searchRequestIsCurrent(request,requestRef.current))return;
      failedPageRef.current={text,offset,append};
      setResults(prev=>({...prev,loading:false,error:error instanceof Error?error.message:'No se pudo buscar.'}));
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
    loadingRef.current=!!trimmed;
    setResults({...emptyResults(),loading:!!trimmed});
    if(!trimmed)return;
    if(immediate)void runSearch(trimmed,0,false,request);
    else timerRef.current=setTimeout(()=>{
      timerRef.current=null;
      void runSearch(trimmed,0,false,request);
    },220);
  },[runSearch]);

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
    if(loadingRef.current||results.error||!results.hasMore||!query.trim())return;
    loadingRef.current=true;
    const request=++requestRef.current;
    setResults(prev=>({...prev,loading:true,error:null}));
    void runSearch(query.trim(),results.offset,true,request);
  };

  return <Sheet visible title="Buscar notas" onClose={onClose} testID="search-sheet">
    <View style={[styles.field,{backgroundColor:c.subtle,borderColor:c.controlBorder}]}>
      <Icon name="search" size={20} color={c.muted}/>
      <TextInput value={query} onChangeText={text=>changeQuery(text)} autoFocus
        placeholder="Buscar en este espacio" placeholderTextColor={c.muted}
        autoCorrect={false} autoCapitalize="none" returnKeyType="search"
        onSubmitEditing={()=>changeQuery(query,true)} accessibilityLabel="Buscar notas en este espacio"
        testID="search-query" style={[theme.typography.noteBody,styles.input,{color:c.text}]}/>
      {query.length>0?<IconButton icon="close" label="Borrar búsqueda" iconSize={18} onPress={()=>changeQuery('')}/>:null}
    </View>
    {!query.trim()?<Text style={[theme.typography.metadata,{color:c.muted}]}>Busca palabras de tus notas. Puedes abrir un resultado o localizarlo sin salir del lienzo.</Text>:null}
    {results.error?<View accessibilityLiveRegion="polite" style={styles.message}>
      <Text style={[theme.typography.metadata,{color:c.danger}]}>{results.error}</Text>
      <Button label="Reintentar" variant="ghost" onPress={retrySearch}/>
    </View>:null}
    {results.loading&&!results.items.length?<View style={styles.message} accessibilityLiveRegion="polite">
      <ActivityIndicator color={c.muted}/><Text style={[theme.typography.metadata,{color:c.muted}]}>Buscando…</Text>
    </View>:null}
    {!results.loading&&!results.error&&results.searched&&!results.items.length?<View style={styles.message} accessibilityLiveRegion="polite">
      <Text style={[theme.typography.label,{color:c.text}]}>No se encontraron notas</Text>
      <Text style={[theme.typography.metadata,{color:c.muted}]}>Prueba con otra palabra o una consulta más corta.</Text>
    </View>:null}
    {results.items.length>0?<View>
      <Text accessibilityLiveRegion="polite" style={[theme.typography.caption,{color:c.muted,marginBottom:4}]}>{results.items.length} {results.hasMore?'resultados cargados':results.items.length===1?'resultado':'resultados'}</Text>
      {results.items.map(note=>{
        const summary=deriveSummary(note.body);
        const excerpt=searchExcerpt(note.body,query);
        return <View key={note.id} style={[styles.result,{borderBottomColor:c.divider}]}>
          <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${summary.title}. ${excerpt}`} onPress={()=>onPick(note)}
            style={({pressed})=>[styles.resultMain,{backgroundColor:pressed?c.subtle:'transparent'}]}>
            <Text numberOfLines={2} style={[theme.typography.noteBody,{fontWeight:'600',color:c.text}]}>{summary.title}</Text>
            {excerpt&&excerpt!==summary.title?<Text numberOfLines={3} style={[theme.typography.metadata,{color:c.muted,lineHeight:20}]}>{excerpt}</Text>:null}
          </Pressable>
          <IconButton icon="fit" iconSize={20} label={`Localizar ${summary.title} en el lienzo`} onPress={()=>onLocate(note)}/>
        </View>;
      })}
    </View>:null}
    {results.hasMore&&!results.error?<Button label={results.loading?'Cargando…':'Cargar más resultados'} variant="secondary" disabled={results.loading} loading={results.loading} onPress={loadMore}/>:null}
  </Sheet>;
}
const styles=StyleSheet.create({
  field:{flexDirection:'row',alignItems:'center',borderWidth:1,borderRadius:8,paddingLeft:12,paddingRight:4,minHeight:48,gap:8},
  input:{flex:1,minWidth:0,minHeight:48,paddingVertical:10,paddingHorizontal:0},
  message:{alignItems:'center',gap:8,paddingVertical:20},
  result:{flexDirection:'row',alignItems:'center',borderBottomWidth:StyleSheet.hairlineWidth,gap:8},
  resultMain:{flex:1,minWidth:0,minHeight:52,paddingVertical:12,gap:4,borderRadius:6},
});
