/** Direcciones que dependen de dónde se ejecuta la aplicación. */
export const environment = {
  /** Front de sys-bnpl, sin barra final. */
  get frontUrl(): string {
    return (process.env.FRONT_URL || 'http://localhost:4200').replace(
      /\/+$/,
      '',
    );
  },
};
