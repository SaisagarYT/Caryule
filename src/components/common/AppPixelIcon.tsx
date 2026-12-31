import React from 'react';
import type { LucideProps } from 'lucide-react';
import {
  AlertTriangle as RawAlertTriangle,
  ArrowLeft as RawArrowLeft,
  ArrowRight as RawArrowRight,
  ArrowUp as RawArrowUp,
  ArrowUpRight as RawArrowUpRight,
  BookmarkPlus as RawBookmarkPlus,
  Bot as RawBot,
  Briefcase as RawBriefcase,
  Camera as RawCamera,
  Check as RawCheck,
  ChevronDown as RawChevronDown,
  ChevronLeft as RawChevronLeft,
  ChevronRight as RawChevronRight,
  ChevronUp as RawChevronUp,
  Clock as RawClock,
  Columns2 as RawColumns2,
  Copy as RawCopy,
  CornerDownLeft as RawCornerDownLeft,
  Cpu as RawCpu,
  Crosshair as RawCrosshair,
  Database as RawDatabase,
  Download as RawDownload,
  ExternalLink as RawExternalLink,
  Eye as RawEye,
  EyeOff as RawEyeOff,
  FileText as RawFileText,
  Film as RawFilm,
  FlaskConical as RawFlaskConical,
  Folder as RawFolder,
  Globe as RawGlobe,
  Hand as RawHand,
  Home as RawHome,
  Image as RawImage,
  KeyRound as RawKeyRound,
  Keyboard as RawKeyboard,
  Layers as RawLayers,
  Lightbulb as RawLightbulb,
  ListChecks as RawListChecks,
  Loader2 as RawLoader2,
  Lock as RawLock,
  LogIn as RawLogIn,
  LogOut as RawLogOut,
  MapPin as RawMapPin,
  Mic as RawMic,
  Minus as RawMinus,
  Moon as RawMoon,
  MoreHorizontal as RawMoreHorizontal,
  Newspaper as RawNewspaper,
  Palette as RawPalette,
  PanelRight as RawPanelRight,
  Paperclip as RawPaperclip,
  Pause as RawPause,
  Pencil as RawPencil,
  Pin as RawPin,
  Play as RawPlay,
  Plus as RawPlus,
  RefreshCw as RawRefreshCw,
  RotateCw as RawRotateCw,
  Search as RawSearch,
  Share2 as RawShare2,
  Shield as RawShield,
  ShieldAlert as RawShieldAlert,
  ShieldCheck as RawShieldCheck,
  SlidersHorizontal as RawSlidersHorizontal,
  Square as RawSquare,
  SquarePen as RawSquarePen,
  Sun as RawSun,
  Terminal as RawTerminal,
  ThumbsDown as RawThumbsDown,
  ThumbsUp as RawThumbsUp,
  Trash2 as RawTrash2,
  Undo2 as RawUndo2,
  User as RawUser,
  Video as RawVideo,
  Workflow as RawWorkflow,
  Wrench as RawWrench,
  X as RawX,
  XCircle as RawXCircle,
  Zap as RawZap,
} from 'lucide-react';
import './AppPixelIcon.css';

function makePixelIcon(Icon: React.ComponentType<LucideProps>, displayName: string) {
  const Wrapped = React.forwardRef<SVGSVGElement, LucideProps>(
    ({ className = '', fill, strokeWidth = 1.75, ...rest }, ref) => {
      const isSolid = Boolean(fill && fill !== 'none');
      const cls = ['caryule-px-icon', isSolid ? 'is-solid' : '', className]
        .filter(Boolean)
        .join(' ');
      return <Icon ref={ref} fill={fill} strokeWidth={strokeWidth} className={cls} {...rest} />;
    }
  );
  Wrapped.displayName = displayName;
  return Wrapped;
}

export const AlertTriangle = makePixelIcon(RawAlertTriangle, 'AlertTriangle');
export const ArrowLeft = makePixelIcon(RawArrowLeft, 'ArrowLeft');
export const ArrowRight = makePixelIcon(RawArrowRight, 'ArrowRight');
export const ArrowUp = makePixelIcon(RawArrowUp, 'ArrowUp');
export const ArrowUpRight = makePixelIcon(RawArrowUpRight, 'ArrowUpRight');
export const BookmarkPlus = makePixelIcon(RawBookmarkPlus, 'BookmarkPlus');
export const Bot = makePixelIcon(RawBot, 'Bot');
export const Briefcase = makePixelIcon(RawBriefcase, 'Briefcase');
export const Camera = makePixelIcon(RawCamera, 'Camera');
export const Check = makePixelIcon(RawCheck, 'Check');
export const ChevronDown = makePixelIcon(RawChevronDown, 'ChevronDown');
export const ChevronLeft = makePixelIcon(RawChevronLeft, 'ChevronLeft');
export const ChevronRight = makePixelIcon(RawChevronRight, 'ChevronRight');
export const ChevronUp = makePixelIcon(RawChevronUp, 'ChevronUp');
export const Clock = makePixelIcon(RawClock, 'Clock');
export const Columns2 = makePixelIcon(RawColumns2, 'Columns2');
export const Copy = makePixelIcon(RawCopy, 'Copy');
export const CornerDownLeft = makePixelIcon(RawCornerDownLeft, 'CornerDownLeft');
export const Cpu = makePixelIcon(RawCpu, 'Cpu');
export const Crosshair = makePixelIcon(RawCrosshair, 'Crosshair');
export const Database = makePixelIcon(RawDatabase, 'Database');
export const Download = makePixelIcon(RawDownload, 'Download');
export const ExternalLink = makePixelIcon(RawExternalLink, 'ExternalLink');
export const Eye = makePixelIcon(RawEye, 'Eye');
export const EyeOff = makePixelIcon(RawEyeOff, 'EyeOff');
export const FileText = makePixelIcon(RawFileText, 'FileText');
export const Film = makePixelIcon(RawFilm, 'Film');
export const FlaskConical = makePixelIcon(RawFlaskConical, 'FlaskConical');
export const Folder = makePixelIcon(RawFolder, 'Folder');
export const Globe = makePixelIcon(RawGlobe, 'Globe');
export const Hand = makePixelIcon(RawHand, 'Hand');
export const Home = makePixelIcon(RawHome, 'Home');
export const Image = makePixelIcon(RawImage, 'Image');
export const KeyRound = makePixelIcon(RawKeyRound, 'KeyRound');
export const Keyboard = makePixelIcon(RawKeyboard, 'Keyboard');
export const Layers = makePixelIcon(RawLayers, 'Layers');
export const Lightbulb = makePixelIcon(RawLightbulb, 'Lightbulb');
export const ListChecks = makePixelIcon(RawListChecks, 'ListChecks');
export const Loader2 = makePixelIcon(RawLoader2, 'Loader2');
export const Lock = makePixelIcon(RawLock, 'Lock');
export const LogIn = makePixelIcon(RawLogIn, 'LogIn');
export const LogOut = makePixelIcon(RawLogOut, 'LogOut');
export const MapPin = makePixelIcon(RawMapPin, 'MapPin');
export const Mic = makePixelIcon(RawMic, 'Mic');
export const Minus = makePixelIcon(RawMinus, 'Minus');
export const Moon = makePixelIcon(RawMoon, 'Moon');
export const MoreHorizontal = makePixelIcon(RawMoreHorizontal, 'MoreHorizontal');
export const Newspaper = makePixelIcon(RawNewspaper, 'Newspaper');
export const Palette = makePixelIcon(RawPalette, 'Palette');
export const PanelRight = makePixelIcon(RawPanelRight, 'PanelRight');
export const Paperclip = makePixelIcon(RawPaperclip, 'Paperclip');
export const Pause = makePixelIcon(RawPause, 'Pause');
export const Pencil = makePixelIcon(RawPencil, 'Pencil');
export const Pin = makePixelIcon(RawPin, 'Pin');
export const Play = makePixelIcon(RawPlay, 'Play');
export const Plus = makePixelIcon(RawPlus, 'Plus');
export const RefreshCw = makePixelIcon(RawRefreshCw, 'RefreshCw');
export const RotateCw = makePixelIcon(RawRotateCw, 'RotateCw');
export const Search = makePixelIcon(RawSearch, 'Search');
export const Share2 = makePixelIcon(RawShare2, 'Share2');
export const Shield = makePixelIcon(RawShield, 'Shield');
export const ShieldAlert = makePixelIcon(RawShieldAlert, 'ShieldAlert');
export const ShieldCheck = makePixelIcon(RawShieldCheck, 'ShieldCheck');
export const SlidersHorizontal = makePixelIcon(RawSlidersHorizontal, 'SlidersHorizontal');
export const Square = makePixelIcon(RawSquare, 'Square');
export const SquarePen = makePixelIcon(RawSquarePen, 'SquarePen');
export const Sun = makePixelIcon(RawSun, 'Sun');
export const Terminal = makePixelIcon(RawTerminal, 'Terminal');
export const ThumbsDown = makePixelIcon(RawThumbsDown, 'ThumbsDown');
export const ThumbsUp = makePixelIcon(RawThumbsUp, 'ThumbsUp');
export const Trash2 = makePixelIcon(RawTrash2, 'Trash2');
export const Undo2 = makePixelIcon(RawUndo2, 'Undo2');
export const User = makePixelIcon(RawUser, 'User');
export const Video = makePixelIcon(RawVideo, 'Video');
export const Workflow = makePixelIcon(RawWorkflow, 'Workflow');
export const Wrench = makePixelIcon(RawWrench, 'Wrench');
export const X = makePixelIcon(RawX, 'X');
export const XCircle = makePixelIcon(RawXCircle, 'XCircle');
export const Zap = makePixelIcon(RawZap, 'Zap');
