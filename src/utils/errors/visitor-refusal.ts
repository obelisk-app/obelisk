import { CodedError } from './codes';

/** Public already supplied a visitor dialog for this particular write. */
export class VisitorRefusal extends CodedError {
  constructor(reason: string) {
    super('publish-rejected', reason);
    this.name = 'VisitorRefusal';
  }
}
