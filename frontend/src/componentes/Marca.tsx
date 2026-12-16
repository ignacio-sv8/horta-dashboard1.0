/** Definido al compilar: el logotipo oficial como data URL, o vacío si no se ha agregado. */
declare const __HORTA_LOGO__: string;

/**
 * Identidad de la aplicación. Para usar el logotipo oficial, cópielo como
 * frontend/public/logo-horta.png y vuelva a compilar. Mientras tanto se muestra una inicial.
 */
export function Marca() {
  return (
    <div className="marca-app">
      {__HORTA_LOGO__ ? (
        <img className="logotipo" src={__HORTA_LOGO__} alt="Felipe Horta Producciones" />
      ) : (
        <span className="monograma" aria-hidden>
          H
        </span>
      )}
      <div>
        <strong>HORTA IA</strong>
        <small>Gestión de Rendiciones</small>
      </div>
    </div>
  );
}
