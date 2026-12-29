/** Base de los errores de negocio. El mensaje puede mostrarse al usuario. */
export abstract class DomainError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}
