import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { AuthService } from '../../service/auth.service';
import { GoogleAuthService } from '../../service/google-auth.service';
import { ThemeService } from '../../service/theme.service';
import { Login } from '../model/login';

@Component({
  selector: 'app-login',
  templateUrl: './login.component.html',
  styleUrls: ['./login.component.scss'],
})
export class LoginComponent implements OnInit {

  data: Login = new Login();
  loading  = false;
  showPw   = false;
  errors: Record<string, string> = {};

  constructor(
    private authService: AuthService,
    private router: Router,
    private msg: MessageService,
    private googleAuth: GoogleAuthService,
    private themeService: ThemeService,
  ) {}

  ngOnInit(): void {
    if (this.authService.isAuthenticate()) this.router.navigate(['/home']);
    // Initialize Google Identity Services so One Tap can fire automatically
    this.googleAuth.initialize(cred => this.handleGoogleCredential(cred));
  }

  touch(field: string): void { this.validateField(field); }

  private validateField(field?: string): boolean {
    const all = !field;
    let ok = true;
    const check = (f: string, fn: () => string | null) => {
      if (!all && f !== field) return;
      const err = fn();
      if (err) { this.errors[f] = err; ok = false; }
      else      { delete this.errors[f]; }
    };

    check('emailOrUserName', () => {
      const v = (this.data.emailOrUserName ?? '').trim();
      if (!v) return 'Email or username is required.';
      return null;
    });
    check('password', () => {
      const v = (this.data.password ?? '').trim();
      if (!v)       return 'Password is required.';
      if (v.length < 3) return 'Password must be at least 3 characters.';
      return null;
    });

    return ok;
  }

  async login(): Promise<void> {
    this.data.emailOrUserName = (this.data.emailOrUserName ?? '').trim();
    this.data.password        = (this.data.password ?? '').trim();
    if (!this.validateField()) return;
    this.loading = true;
    delete this.errors['server'];
    try {
      await this.authService.login(this.data);
    } catch (err: any) {
      this.errors['server'] = typeof err === 'string' ? err : 'Giriş başarısız. Bilgilerinizi kontrol edin.';
    } finally {
      this.loading = false;
    }
  }

  loginWithGoogle(): void {
    this.googleAuth.prompt();
  }

  private async handleGoogleCredential(credential: string): Promise<void> {
    this.loading = true;
    try {
      const res = await this.googleAuth.loginWithCredential(credential);
      const token: string = res?.data?.token ?? res?.data?.Token ?? '';
      if (!token) {
        this.msg.add({ severity: 'error', summary: 'Error',
          detail: res?.errorMessages?.[0] ?? 'Google login failed.' });
        return;
      }
      localStorage.setItem('sbToken', token);
      this.themeService.loadFromServer();
      await this.router.navigate(['/home']);
    } catch {
      this.msg.add({ severity: 'error', summary: 'Error',
        detail: 'Google login failed. Try again.' });
    } finally {
      this.loading = false;
    }
  }
}
