/**
 * Declaraciones MÍNIMAS de React. El paquete @types/react no estaba disponible al construir
 * esta versión. Para activar la verificación completa:
 *   npm install -D @types/react@19 @types/react-dom@19   y eliminar este archivo.
 */
declare namespace React {
  type Key = string | number;
  type ReactNode = any;
  type SetStateAction<S> = S | ((previo: S) => S);
  type Dispatch<A> = (valor: A) => void;
  interface MutableRefObject<T> {
    current: T;
  }
  interface Context<T> {
    Provider: (props: { value: T; children?: ReactNode }) => any;
    readonly _tipo?: T;
  }
  type SVGAttributes<_T = unknown> = Record<string, any>;
  type FormEvent = { preventDefault(): void; currentTarget: any; target: any };
  type ChangeEvent = FormEvent;
}

declare module 'react' {
  export = React;
  export as namespace React;
}

declare namespace React {
  function useState<S>(inicial: S | (() => S)): [S, Dispatch<SetStateAction<S>>];
  function useState<S = undefined>(): [S | undefined, Dispatch<SetStateAction<S | undefined>>];
  function useEffect(efecto: () => void | (() => void), dependencias?: readonly unknown[]): void;
  function useMemo<T>(fabrica: () => T, dependencias: readonly unknown[]): T;
  function useCallback<T extends (...args: any[]) => any>(fn: T, dependencias: readonly unknown[]): T;
  function useRef<T>(inicial: T): MutableRefObject<T>;
  function useRef<T>(inicial: T | null): MutableRefObject<T | null>;
  function useContext<T>(contexto: Context<T>): T;
  function createContext<T>(valor: T): Context<T>;
  function useSyncExternalStore<T>(suscribir: (aviso: () => void) => () => void, obtener: () => T): T;
  function useId(): string;
  const StrictMode: (props: { children?: ReactNode }) => any;
  const Fragment: (props: { children?: ReactNode; key?: Key }) => any;
}

declare module 'react/jsx-runtime' {
  export namespace JSX {
    type Element = any;
    interface ElementChildrenAttribute {
      children: unknown;
    }
    interface IntrinsicAttributes {
      key?: string | number | null;
    }
    interface IntrinsicElements {
      [nombre: string]: any;
    }
  }
  export const jsx: any;
  export const jsxs: any;
  export const Fragment: any;
}

declare module 'react-dom/client' {
  export function createRoot(contenedor: Element): { render(nodo: unknown): void };
}
