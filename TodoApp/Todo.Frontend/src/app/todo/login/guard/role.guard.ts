import { ActivatedRouteSnapshot, CanActivate, Router, RouterStateSnapshot } from '@angular/router';
import { Observable } from 'rxjs';
import { Injectable } from '@angular/core';
import { AuthService } from '../../service/auth.service';
import { MessageService } from 'primeng/api';

@Injectable({
    providedIn: 'root'
})
export class RoleGuard implements CanActivate {

    constructor(private authService: AuthService, private router: Router, private messageService: MessageService) { }

    canActivate(
        next: ActivatedRouteSnapshot,
        state: RouterStateSnapshot): Observable<boolean> | Promise<boolean> | boolean {

        const requiredRoles = next.data["roles"] as string[] | undefined;

        if (this.authService.hasRequiredRoles(requiredRoles)) {
            return true;
        }

        this.messageService.add({ severity: 'error', summary: 'Yetkisiz Erişim', detail: "Bu sayfaya erişim yetkiniz yok" });
        this.router.navigate(['/home']);
        return false;
    }
}
