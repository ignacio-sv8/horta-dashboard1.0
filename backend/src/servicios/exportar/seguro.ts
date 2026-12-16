/** Un texto que una planilla podría interpretar como fórmula. */
export const pareceFormula = (valor: string): boolean => /^[\s ]*[=+\-@＝＋－＠]|^[\t\r\n]/.test(valor);
