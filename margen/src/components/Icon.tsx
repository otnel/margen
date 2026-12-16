import React from 'react';
import { Platform } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';
import { iconSizes, iconStroke } from '@/design/tokens';

export type IconName =
  | 'search' | 'more' | 'plus' | 'minus' | 'close' | 'chevron-down' | 'chevron-right' | 'chevron-left'
  | 'check' | 'trash' | 'link' | 'edit' | 'share' | 'import' | 'doc' | 'image' | 'sketch' | 'ruler'
  | 'compass' | 'eraser' | 'undo' | 'redo' | 'fit' | 'list' | 'check-square' | 'folder' | 'move'
  | 'arrow-up' | 'arrow-down' | 'arrow-left' | 'arrow-right' | 'eye' | 'sparkle' | 'swap' | 'file' | 'hand' | 'pen' | 'paperclip'
  | 'tag' | 'stats' | 'copy' | 'duplicate' | 'clock' | 'info' | 'grid' | 'measure' | 'template' | 'filter'
  | 'bookmark' | 'pin' | 'expand' | 'collapse' | 'warning' | 'protractor' | 'lasso' | 'backlink'
  | 'settings' | 'calendar' | 'align' | 'select-all' | 'zoom-reset';

interface IconProps {
  name: IconName;
  size?: number;
  color: string;
  strokeWidth?: number;
}

export function Icon({ name, size = iconSizes.xl, color, strokeWidth = iconStroke }: IconProps) {
  const s = { stroke: color, strokeWidth, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, fill: 'none' };
  const dot = { fill: color };
  let content: React.ReactNode;
  switch (name) {
    case 'search':
      content = (<><Circle cx={10.5} cy={10.5} r={6.5} {...s} /><Path d="m16 16 5 5" {...s} /></>);
      break;
    case 'more':
      content = Platform.OS === 'ios'
        ? <><Circle cx={5} cy={12} r={1.5} {...dot} /><Circle cx={12} cy={12} r={1.5} {...dot} /><Circle cx={19} cy={12} r={1.5} {...dot} /></>
        : <><Circle cx={12} cy={5} r={1.5} {...dot} /><Circle cx={12} cy={12} r={1.5} {...dot} /><Circle cx={12} cy={19} r={1.5} {...dot} /></>;
      break;
    case 'plus':
      content = <Path d="M12 5v14M5 12h14" {...s} />;
      break;
    case 'minus':
      content = <Path d="M5 12h14" {...s} />;
      break;
    case 'close':
      content = <Path d="M6 6l12 12M18 6 6 18" {...s} />;
      break;
    case 'chevron-down':
      content = <Path d="m6 9 6 6 6-6" {...s} />;
      break;
    case 'chevron-right':
      content = <Path d="m9 6 6 6-6 6" {...s} />;
      break;
    case 'chevron-left':
      content = <Path d="m15 6-6 6 6 6" {...s} />;
      break;
    case 'check':
      content = <Path d="m5 12.5 4.5 4.5L19 7" {...s} />;
      break;
    case 'trash':
      content = <Path d="M4 7h16M9 7V4.5h6V7M6 7l1 13h10l1-13M10 11v5M14 11v5" {...s} />;
      break;
    case 'link':
      content = <Path d="M10.5 13.5a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1M13.5 10.5a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1" {...s} />;
      break;
    case 'edit':
      content = <Path d="M4 20h4l10.5-10.5-4-4L4 16v4ZM13.5 6.5l4 4" {...s} />;
      break;
    case 'share':
      content = <Path d="M12 15V4M8 8l4-4 4 4M5 13v7h14v-7" {...s} />;
      break;
    case 'import':
      content = <Path d="M12 4v12M8 12l4 4 4-4M5 20h14" {...s} />;
      break;
    case 'doc':
    case 'file':
      content = <Path d="M6 3h7l5 5v13H6V3ZM13 3v5h5" {...s} />;
      break;
    case 'image':
      content = (<><Rect x={3} y={5} width={18} height={14} rx={2} {...s} /><Circle cx={8.5} cy={10} r={1.4} {...s} /><Path d="m21 16-5-5-7 8" {...s} /></>);
      break;
    case 'sketch':
    case 'pen':
      content = <Path d="M4 20l4.5-1 11-11-3.5-3.5-11 11L4 20ZM14.5 6l3.5 3.5" {...s} />;
      break;
    case 'ruler':
      content = <Path d="M4 16 16 4l4 4L8 20l-4-4ZM8.5 11.5l2 2M11.5 8.5l2 2M14.5 5.5l2 2" {...s} />;
      break;
    case 'compass':
      content = (<><Circle cx={12} cy={12} r={9} {...s} /><Path d="m15.5 8.5-2 5-5 2 2-5 5-2Z" {...s} /></>);
      break;
    case 'eraser':
      content = <Path d="M4 16.5 13.5 7l5 5-8 8H7.5L4 16.5ZM12 8.5l4 4M5 21h15" {...s} />;
      break;
    case 'undo':
      content = <Path d="M9 7 4 12l5 5M4 12h10a5 5 0 0 1 5 5v1" {...s} />;
      break;
    case 'redo':
      content = <Path d="m15 7 5 5-5 5M20 12H10a5 5 0 0 0-5 5v1" {...s} />;
      break;
    case 'fit':
      content = <Path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" {...s} />;
      break;
    case 'list':
      content = (<><Circle cx={5} cy={6.5} r={1.5} {...dot} /><Circle cx={5} cy={12} r={1.5} {...dot} /><Circle cx={5} cy={17.5} r={1.5} {...dot} /><Path d="M9 6.5h11M9 12h11M9 17.5h11" {...s} /></>);
      break;
    case 'check-square':
      content = <Path d="m8.5 11.5 2.5 2.5 5.5-6M20 12v8H4V4h11" {...s} />;
      break;
    case 'folder':
      content = <Path d="M3 6h6l2 2h10v11H3V6Z" {...s} />;
      break;
    case 'move':
      content = <Path d="M12 3v18M3 12h18M9 6l3-3 3 3M9 18l3 3 3-3M6 9l-3 3 3 3M18 9l3 3-3 3" {...s} />;
      break;
    case 'arrow-up':
      content = <Path d="M12 19V5M6 11l6-6 6 6" {...s} />;
      break;
    case 'arrow-down':
      content = <Path d="M12 5v14M6 13l6 6 6-6" {...s} />;
      break;
    case 'arrow-left':
      content = <Path d="M19 12H5M11 6l-6 6 6 6" {...s} />;
      break;
    case 'arrow-right':
      content = <Path d="M5 12h14M13 6l6 6-6 6" {...s} />;
      break;
    case 'eye':
      content = (<><Path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z" {...s} /><Circle cx={12} cy={12} r={3} {...s} /></>);
      break;
    case 'sparkle':
      content = <Path d="m12 3 1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8L12 3ZM18.5 15.5l.7 2 2 .7-2 .7-.7 2-.7-2-2-.7 2-.7.7-2Z" {...s} />;
      break;
    case 'swap':
      content = <Path d="M7 4 3 8l4 4M3 8h14M17 20l4-4-4-4M21 16H7" {...s} />;
      break;
    case 'hand':
      content = <Path d="M8 13V5.5a1.5 1.5 0 0 1 3 0V11m0-6.5v-1a1.5 1.5 0 0 1 3 0V11m0-6v.5a1.5 1.5 0 0 1 3 0V13m0-5a1.5 1.5 0 0 1 3 0v6a7 7 0 0 1-7 7h-1.5a6 6 0 0 1-4.8-2.4L4 14.5a1.6 1.6 0 0 1 2.5-2L8 14" {...s} />;
      break;
    case 'paperclip':
      content = <Path d="M20 11.5 12.2 19.3a4.5 4.5 0 0 1-6.4-6.4l8-8a3 3 0 0 1 4.3 4.3l-8 8a1.5 1.5 0 0 1-2.2-2.1l7.2-7.2" {...s} />;
      break;
    case 'tag':
      content = (<><Path d="M3 11.5V4a1 1 0 0 1 1-1h7.5l8.7 8.7a1.6 1.6 0 0 1 0 2.3l-6.2 6.2a1.6 1.6 0 0 1-2.3 0L3 11.5Z" {...s} /><Circle cx={8} cy={8} r={1.5} {...dot} /></>);
      break;
    case 'stats':
      content = <Path d="M4 20h16M7.5 20v-5M12 20V9M16.5 20V4.5" {...s} />;
      break;
    case 'copy':
      content = (<><Rect x={8.5} y={8.5} width={11.5} height={11.5} rx={1.6} {...s} /><Path d="M15.5 8.5V5.6A1.6 1.6 0 0 0 13.9 4H5.6A1.6 1.6 0 0 0 4 5.6v8.3a1.6 1.6 0 0 0 1.6 1.6h2.9" {...s} /></>);
      break;
    case 'duplicate':
      content = (<><Rect x={8.5} y={8.5} width={11.5} height={11.5} rx={2} {...s} /><Path d="M8.5 15.5H6.5a2 2 0 0 1-2-2V6.5a2 2 0 0 1 2-2h7a2 2 0 0 1 2 2v2M14.25 11.5v5.5M11.5 14.25h5.5" {...s} /></>);
      break;
    case 'clock':
      content = (<><Circle cx={12} cy={12} r={8.5} {...s} /><Path d="M12 7.5V12l3 2" {...s} /></>);
      break;
    case 'info':
      content = (<><Circle cx={12} cy={12} r={8.5} {...s} /><Path d="M12 11v5.5M12 7.6v.1" {...s} /></>);
      break;
    case 'grid':
      content = (<><Rect x={4} y={4} width={6.5} height={6.5} rx={1.2} {...s} /><Rect x={13.5} y={4} width={6.5} height={6.5} rx={1.2} {...s} /><Rect x={4} y={13.5} width={6.5} height={6.5} rx={1.2} {...s} /><Rect x={13.5} y={13.5} width={6.5} height={6.5} rx={1.2} {...s} /></>);
      break;
    case 'measure':
      content = <Path d="M4 5v14M20 5v14M4 12h16M7 9l-3 3 3 3M17 9l3 3-3 3" {...s} />;
      break;
    case 'template':
      content = (<><Rect x={3.5} y={4} width={17} height={16} rx={2} {...s} /><Path d="M3.5 9h17M9 9v11" {...s} /></>);
      break;
    case 'filter':
      content = <Path d="M4 5h16l-6.2 7.2V19l-3.6-1.8v-5L4 5Z" {...s} />;
      break;
    case 'bookmark':
      content = <Path d="M6.5 3.5h11a1 1 0 0 1 1 1V20l-6.5-4.3L5.5 20V4.5a1 1 0 0 1 1-1Z" {...s} />;
      break;
    case 'pin':
      content = <Path d="M9 4h6M10 4v5.2L6 13v1.5h12V13l-4-3.8V4M12 14.5V20" {...s} />;
      break;
    case 'expand':
      content = <Path d="M14 4h6v6M20 4l-6.5 6.5M10 20H4v-6M4 20l6.5-6.5" {...s} />;
      break;
    case 'collapse':
      content = <Path d="M4 4l6.5 6.5M5 10.5h5.5V5M20 20l-6.5-6.5M19 13.5h-5.5V19" {...s} />;
      break;
    case 'warning':
      content = (<><Path d="M10.3 5a2 2 0 0 1 3.4 0l6.1 12.5a2 2 0 0 1-1.7 3H5.9a2 2 0 0 1-1.7-3L10.3 5Z" {...s} /><Path d="M12 9.5v4.5M12 17.2v.1" {...s} /></>);
      break;
    case 'protractor':
      content = (<><Path d="M3.5 16.5a8.5 8.5 0 0 1 17 0H3.5Z" {...s} /><Path d="M12 8v3M6 10.5l1.8 1.8M18 10.5l-1.8 1.8" {...s} /></>);
      break;
    case 'lasso':
      content = (<><Path d="M8 16.4C5.6 15.3 4 13.1 4 10.6 4 7 7.6 4.2 12 4.2s8 2.8 8 6.4-3.6 6.4-8 6.4c-1.6 0-3-.4-4-1.1" {...s} /><Path d="M8 16.4c-1.4.8-2 2.2-1.2 3.1.7.8 2 .6 2.9-.3" {...s} /></>);
      break;
    case 'backlink':
      content = <Path d="M8.5 14 4 9.5l4.5-4.5M4 9.5h9.5a6.5 6.5 0 0 1 6.5 6.5V19" {...s} />;
      break;
    case 'settings':
      content = (<><Path d="M4 7h6M14 7h6M4 12h10M18 12h2M4 17h3M11 17h9" {...s} /><Circle cx={12} cy={7} r={2} {...s} /><Circle cx={16} cy={12} r={2} {...s} /><Circle cx={9} cy={17} r={2} {...s} /></>);
      break;
    case 'calendar':
      content = (<><Rect x={4} y={5} width={16} height={15} rx={2} {...s} /><Path d="M4 10h16M8 3.5v3M16 3.5v3M8.5 14h3M14 14h2" {...s} /></>);
      break;
    case 'align':
      content = <Path d="M4 6h16M4 12h10M4 18h14" {...s} />;
      break;
    case 'select-all':
      content = <Path d="m4 7 1.6 1.6L8.4 5.8M11 7h9M4 12.5l1.6 1.6 2.8-2.8M11 12.5h9M4 18l1.6 1.6 2.8-2.8M11 18h9" {...s} />;
      break;
    case 'zoom-reset':
      content = (<><Circle cx={10.5} cy={10.5} r={6.5} {...s} /><Path d="m16 16 5 5" {...s} /><Path d="M8.5 8.5v4M12.5 8.5v4" {...s} /><Circle cx={10.5} cy={9.25} r={0.6} {...dot} /><Circle cx={10.5} cy={11.75} r={0.6} {...dot} /></>);
      break;
    default:
      content = <Circle cx={12} cy={12} r={8} {...s} />;
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {content}
    </Svg>
  );
}
