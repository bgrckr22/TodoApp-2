import { Injectable } from '@angular/core';
import { ActivatedRouteSnapshot, CanActivate, Router, RouterStateSnapshot, UrlTree } from '@angular/router';
import { Observable } from 'rxjs';
import { AuthService } from '../../service/auth.service';
import { MessageService } from 'primeng/api';

@Injectable({
    providedIn: 'root'
})

export class AuthGuard implements CanActivate {

    constructor(private authService: AuthService, private router: Router, private messageService: MessageService) { }

    canActivate(
        route: ActivatedRouteSnapshot,
        state: RouterStateSnapshot): Observable<boolean | UrlTree> | Promise<boolean | UrlTree> | boolean | UrlTree {
        this.authService.identityCheck();

        if (this.authService.isAuthenticated) {
            return true;
        }

        this.messageService.add({ severity: 'error', summary: 'Yetkisiz Erişim', detail: "Oturum Açmanız Gerekiyor" });
        return this.router.createUrlTree(['/login'], { queryParams: { returnUrl: state.url } });
    }

}
