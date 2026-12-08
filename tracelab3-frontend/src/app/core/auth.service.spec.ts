import { firstValueFrom, of } from 'rxjs';
import { AuthService } from './auth.service';

describe('AuthService', () => {

  const createService = (routeSegments: string[]) => {
    const route = {
      snapshot: {
        children: [{ url: routeSegments.map(path => ({ path })) }]
      }
    } as any;
    const router = { navigate: jasmine.createSpy('navigate').and.resolveTo(true) } as any;
    const userController = {
      getProfileForUser: jasmine.createSpy('getProfileForUser').and.returnValue(of({ data: {} })),
      login: jasmine.createSpy('login')
    } as any;

    return { service: new AuthService(route, router, userController), userController, router };
  };

  beforeEach(() => jasmine.clock().install());
  afterEach(() => jasmine.clock().uninstall());

  it('does not request the profile on the legacy QR routes', () => {
    for (const segment of ['q', 'p', 'q-cd', 'p-cd']) {
      const { userController } = createService([segment]);

      jasmine.clock().tick(1000);

      expect(userController.getProfileForUser)
        .withContext(`route ${segment}`)
        .not.toHaveBeenCalled();
    }
  });

  it('requests the profile on a protected route', () => {
    const { userController } = createService(['home']);

    jasmine.clock().tick(1000);

    expect(userController.getProfileForUser).toHaveBeenCalledTimes(1);
  });

  it('does not fetch a profile or redirect after rejected credentials', () => {
    const { service, userController, router } = createService(['login']);
    userController.login.and.returnValue(of({ status: 'ERROR' }));
    service.login('test', 'invalid', '/home');
    expect(userController.getProfileForUser).not.toHaveBeenCalled();
    expect(router.navigate).not.toHaveBeenCalled();
  });

  it('checks the session on a direct login-page visit', () => {
    const { userController } = createService(['login']);
    jasmine.clock().tick(1000);
    expect(userController.getProfileForUser).toHaveBeenCalledTimes(1);
  });

  it('redirects after login only once an active profile has loaded', async () => {
    const { service, userController, router } = createService(['login']);
    userController.login.and.returnValue(of({ status: 'OK' }));
    userController.getProfileForUser.and.returnValues(
      of({ data: { status: 'DEACTIVATED' } }),
      of({ data: { status: 'ACTIVE' } })
    );
    service.login('test', 'example', '/home');
    await Promise.resolve();
    await Promise.resolve();
    expect(router.navigate).not.toHaveBeenCalled();
    service.login('test', 'example', '/home');
    await Promise.resolve();
    await Promise.resolve();
    expect(router.navigate).toHaveBeenCalledOnceWith(['/home']);
  });

  it('reports a response without profile data as unauthenticated', async () => {
    const { service, userController } = createService(['home']);
    userController.getProfileForUser.and.returnValue(of({ status: 'ERROR' }));
    const next = firstValueFrom(service.userProfile$);
    jasmine.clock().tick(1000);
    expect(await next).toBeNull();
  });
});
