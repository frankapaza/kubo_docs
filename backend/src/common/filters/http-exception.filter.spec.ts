import { HttpExceptionFilter } from './http-exception.filter';

describe('HttpExceptionFilter', () => {
  it('un 5xx en un enlace de firma no deja el token en los registros', () => {
    const filter = new HttpExceptionFilter();
    const logged: string[] = [];
    (filter as any).logger = { error: (m: string) => logged.push(m) };
    const res = { status: jest.fn().mockReturnThis(), json: jest.fn() };
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({ method: 'GET', url: '/api/v1/deliverable-sign/SECRETO_token-123/pdf' }),
        getResponse: () => res,
      }),
    };
    filter.catch(new Error('fallo del PDF'), host as never);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(logged.join(' ')).toContain('/deliverable-sign/***/pdf');
    expect(logged.join(' ')).not.toContain('SECRETO_token-123');
  });
});
