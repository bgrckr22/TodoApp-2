import { Inject, Injectable } from '@angular/core';
import { Token } from '../login/model/token';
import { HttpClient } from '@angular/common/http';
import { Login } from '../login/model/login';
import { MessageService } from 'primeng/api';
import { Router } from '@angular/router';
import { JwtHelperService } from '@auth0/angular-jwt';
import { DecodeService } from './decode.service';
import { Register } from '../register/model/register';
import { NotificationService } from '../notification/service/notification.service';
import { ThemeService } from './theme.service';

@Injectable({
  providedIn: 'root'
})
export class AuthService {

  adminToken: Token = new Token();

  constructor(
    @Inject("apiUrl") private apiUrl: string,
    private httpClient: HttpClient,
    private router: Router,
    private messageService: MessageService,
    private jwtHelper: JwtHelperService,
    private decoder: DecodeService,
    private notificationService: NotificationService,
    private themeService: ThemeService,
  ) { }

  isAuthenticate() {
    if (localStorage.getItem("sbToken")) {
      return true;
    }
    return false;
  }

  login(adminLogin: Login): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.httpClient.post<any>(this.apiUrl + "Auth/Login", adminLogin).subscribe({
        next: (res) => {
          const token = res?.data?.token ?? res?.data?.Token ?? '';
          if (!token) {
            reject(res?.errorMessages?.[0] ?? 'Giriş başarısız.');
            return;
          }
          this.adminToken = res.data;
          localStorage.setItem("sbToken", token);
          // Load THIS user's saved theme (themes are per-account, not per-device).
          this.themeService.loadFromServer();
          const hubUrl = this.apiUrl.replace('/api/', '') + '/hub/notifications';
          this.notificationService.connect(hubUrl);
          this.notificationService.loadUnreadCount().subscribe();
          this.router.navigate(["/home"]);
          resolve();
        },
        error: (err) => {
          const msg = err?.error?.errorMessages?.[0]
            ?? err?.error?.title
            ?? err?.error
            ?? 'Giriş başarısız. Bilgilerinizi kontrol edin.';
          reject(typeof msg === 'string' ? msg : JSON.stringify(msg));
        },
      });
    });
  }

  register(data: Register): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.httpClient.post<any>(this.apiUrl + "Auth/Register", data).subscribe({
        next: (res) => {
          if (!res?.isSuccessful) {
            reject(res?.errorMessages?.[0] ?? 'Kayıt başarısız.');
            return;
          }
          resolve();
        },
        error: (err) => {
          const msg = err?.error?.errorMessages?.[0]
            ?? err?.error?.title
            ?? err?.error
            ?? 'Kayıt başarısız. Lütfen tekrar deneyin.';
          reject(typeof msg === 'string' ? msg : JSON.stringify(msg));
        },
      });
    });
  }

  forgotPassword(email: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      this.httpClient.post<any>(this.apiUrl + "Auth/ForgotPassword", { email }).subscribe({
        next: (res) => resolve(res?.data ?? ''),
        error: (err) => {
          const msg = err?.error?.errorMessages?.[0] ?? 'İstek gönderilemedi.';
          reject(typeof msg === 'string' ? msg : 'İstek gönderilemedi.');
        },
      });
    });
  }

  confirmEmail(email: string, token: string): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      this.httpClient.post<any>(this.apiUrl + "Auth/ConfirmEmail", { email, token }).subscribe({
        next: (res) => {
          if (!res?.isSuccessful) { reject(res?.errorMessages?.[0] ?? 'Doğrulama başarısız.'); return; }
          resolve(res?.data ?? 'Hesabın doğrulandı. Artık giriş yapabilirsin.');
        },
        error: (err) => {
          const msg = err?.error?.errorMessages?.[0] ?? 'Doğrulama başarısız.';
          reject(typeof msg === 'string' ? msg : 'Doğrulama başarısız.');
        },
      });
    });
  }

  resetPassword(email: string, token: string, newPassword: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      this.httpClient.post<any>(this.apiUrl + "Auth/ResetPassword", { email, token, newPassword }).subscribe({
        next: (res) => {
          if (!res?.isSuccessful) { reject(res?.errorMessages?.[0] ?? 'Sıfırlama başarısız.'); return; }
          resolve();
        },
        error: (err) => {
          const msg = err?.error?.errorMessages?.[0] ?? 'Şifre sıfırlanamadı.';
          reject(typeof msg === 'string' ? msg : 'Şifre sıfırlanamadı.');
        },
      });
    });
  }

  logout() {
    localStorage.removeItem("sbToken");
    // Forget this device's theme so the next user starts from their own preference.
    this.themeService.resetToDefault();
    setTimeout(() => {
      this.router.navigate(["/login"]);
    }, 750);
    this.messageService.add({ severity: 'info', summary: 'Bilgi', detail: "Logout is Succeed" });
  }

  hasRequiredRoles(requiredRoles?: string[]): boolean {
    if (!this.isAuthenticated) {
      return false;
    }
    if (!requiredRoles || requiredRoles.length === 0) {
      return true;
    }
    const userRoles = this.decoder.getRoles();
    return requiredRoles.some(role => userRoles.includes(role));
  }

  identityCheck() {
    const token = localStorage.getItem("sbToken");
    let expired: boolean;

    try {
      expired = this.jwtHelper.isTokenExpired(token);
    }
    catch (error) {
      expired = true;
    }
    _isAuthenticated = token != null && !expired;
  }


  get isAuthenticated(): boolean {
    return _isAuthenticated;
  }
}

export let _isAuthenticated: boolean;
