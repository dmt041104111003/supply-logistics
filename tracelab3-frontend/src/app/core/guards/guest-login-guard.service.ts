import { Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { AuthService } from '../auth.service';
import { ApiUserGet } from '../../../api/model/apiUserGet';

@Injectable({ providedIn: 'root' })
export class GuestLoginGuardService {
  constructor(private auth: AuthService, private router: Router) {}

  async canActivate() {
    const profile = await firstValueFrom(this.auth.userProfile$);
    return profile?.status === ApiUserGet.StatusEnum.ACTIVE
      ? this.router.createUrlTree(['/home'])
      : true;
  }
}
