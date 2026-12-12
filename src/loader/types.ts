import type { AnyCommandDefinition } from '../commands/types.js';
import type { EventDefinition } from '../events/types.js';
import type { ButtonDefinition, ModalDefinition, SelectMenuDefinition } from '../components/types.js';

export interface ModuleLoaderOptions {
  /** Directory containing slash and context menu commands */
  commandsDir?: string;
  /** Directory containing Discord event listeners */
  eventsDir?: string;
  /** Directory containing interactive components (buttons, select menus, modals) */
  componentsDir?: string;
  /** Valid file extensions to load (defaults to ['.ts', '.js', '.mjs', '.cjs']) */
  extensions?: string[];
  /** Patterns or file names to ignore */
  ignore?: (string | RegExp)[];
  /** Whether to watch directories and hot-reload changes during development */
  watch?: boolean;
  /** Debounce delay in milliseconds for file system change events (defaults to 150) */
  watchDebounceMs?: number;
}

export type LoadedModuleItem =
  | { type: 'command'; definition: AnyCommandDefinition }
  | { type: 'event'; definition: EventDefinition<any> }
  | { type: 'component'; definition: ButtonDefinition | SelectMenuDefinition | ModalDefinition };

export interface LoadResult {
  commands: number;
  events: number;
  components: number;
  files: number;
  errors: { file: string; error: Error }[];
}

export interface HotReloadEvent {
  file: string;
  type: 'add' | 'change' | 'unlink';
  reloaded: {
    commands: number;
    events: number;
    components: number;
  };
}
