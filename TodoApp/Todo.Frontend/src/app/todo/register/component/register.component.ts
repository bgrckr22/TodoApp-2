import { Component, OnInit } from '@angular/core';
import { Router } from '@angular/router';
import { MessageService } from 'primeng/api';
import { AuthService } from '../../service/auth.service';
import { GoogleAuthService } from '../../service/google-auth.service';
import { ThemeService } from '../../service/theme.service';
import { Register } from '../model/register';

@Component({
  selector: 'app-register',
  templateUrl: './register.component.html',
  styleUrls: ['./register.component.scss'],
})
export class RegisterComponent implements OnInit {

  register: Register = new Register();
  confirmPassword = '';
  loading = false;
  showPw  = false;
  showConfirmPw = false;
  errors: Record<string, string> = {};

  /** After a successful sign-up we switch the card to a "verify your e-mail" state. */
  registered = false;
  registeredEmail = '';

  pwRules    = { length: false, upper: false, lower: false, digit: false, special: false };
  pwStrength = 0;
  pwColor    = '#334155';

  constructor(
    private authService: AuthService,
    private router: Router,
    private msg: MessageService,
    private googleAuth: GoogleAuthService,
    private themeService: ThemeService,
  ) {}

  ngOnInit(): void {
    if (this.authService.isAuthenticate()) this.router.navigate(['/home']);
    this.googleAuth.initialize(cred => this.handleGoogleCredential(cred));
  }

  touch(field: string): void { this.validateField(field); }

  onPwInput(): void {
    const pw = this.register.password ?? '';
    this.pwRules = {
      length:  pw.length >= 8,
      upper:   /[A-Z]/.test(pw),
      lower:   /[a-z]/.test(pw),
      digit:   /[0-9]/.test(pw),
      special: /[!@#$%^&*()\-_=+\[\]{};':"\\|,.<>\/?]/.test(pw),
    };
    const score = Object.values(this.pwRules).filter(Boolean).length;
    this.pwStrength = score * 20;
    const colors = ['#334155','#ef4444','#f97316','#eab308','#22c55e','#6366f1'];
    this.pwColor = colors[score];
    this.validateField('password');
  }

  private validateField(field?: string): boolean {
    const all = !field;
    let ok = true;
    const check = (f: string, fn: () => string | null) => {
      if (!all && f !== field) return;
      const err = fn();
      if (err) { this.errors[f] = err; ok = false; }
      else     { delete this.errors[f]; }
    };

    check('firstName', () => {
      const v = (this.register.firstName ?? '').trim();
      if (!v)       return 'First name is required.';
      if (v.length < 2) return 'At least 2 characters.';
      return null;
    });
    check('lastName', () => {
      const v = (this.register.lastName ?? '').trim();
      if (!v)       return 'Last name is required.';
      if (v.length < 2) return 'At least 2 characters.';
      return null;
    });
    check('email', () => {
      const v = (this.register.email ?? '').trim();
      if (!v) return 'Email is required.';
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v)) return 'Enter a valid email address.';
      return null;
    });
    check('username', () => {
      const v = (this.register.username ?? '').trim();
      if (!v)       return 'Username is required.';
      if (v.length < 3)    return 'At least 3 characters.';
      if (/\s/.test(v))    return 'Username cannot contain spaces.';
      if (!/^[a-zA-Z0-9_.\-]+$/.test(v)) return 'Only letters, numbers, _ . - allowed.';
      return null;
    });
    check('password', () => {
      const v = this.register.password ?? '';
      if (!v)             return 'Şifre gereklidir.';
      if (v !== v.trim()) return 'Şifre boşlukla başlayamaz veya bitemez.';
      if (!this.pwRules.length)  return 'En az 8 karakter gereklidir.';
      if (!this.pwRules.upper)   return 'En az bir büyük harf (A–Z) ekleyin.';
      if (!this.pwRules.lower)   return 'En az bir küçük harf (a–z) ekleyin.';
      if (!this.pwRules.digit)   return 'En az bir rakam (0–9) ekleyin.';
      if (!this.pwRules.special) return 'En az bir özel karakter (!@#$%^&*) ekleyin.';
      return null;
    });
    check('confirmPassword', () => {
      if (!this.confirmPassword) return 'Şifre tekrarı gereklidir.';
      if (this.confirmPassword !== this.register.password) return 'Şifreler eşleşmiyor.';
      return null;
    });

    return ok;
  }

  async registerFunc(): Promise<void> {
    this.register.firstName = (this.register.firstName ?? '').trim();
    this.register.lastName  = (this.register.lastName  ?? '').trim();
    this.register.email     = (this.register.email     ?? '').trim().toLowerCase();
    this.register.username  = (this.register.username  ?? '').trim();
    this.register.password  = (this.register.password  ?? '').trim();

    if (!this.validateField()) return;

    this.loading = true;
    delete this.errors['server'];
    try {
      await this.authService.register(this.register);
      // Account starts unconfirmed — sign-in is blocked until the user clicks the
      // activation link we e-mailed. Show the "check your inbox" state instead of
      // auto-logging in.
      this.registeredEmail = this.register.email;
      this.registered = true;
    } catch (err: any) {
      this.errors['server'] = typeof err === 'string' ? err : 'Kayıt başarısız. Lütfen tekrar deneyin.';
    } finally {
      this.loading = false;
    }
  }

  signUpWithGoogle(): void {
    this.googleAuth.prompt();
  }

  private async handleGoogleCredential(credential: string): Promise<void> {
    this.loading = true;
    try {
      const res = await this.googleAuth.loginWithCredential(credential);
      const token: string = res?.data?.token ?? res?.data?.Token ?? '';
      if (!token) {
        this.msg.add({ severity: 'error', summary: 'Error',
          detail: res?.errorMessages?.[0] ?? 'Google sign-up failed.' });
        return;
      }
      localStorage.setItem('sbToken', token);
      this.themeService.loadFromServer();
      await this.router.navigate(['/home']);
    } catch {
      this.msg.add({ severity: 'error', summary: 'Error',
        detail: 'Google sign-up failed. Try again.' });
    } finally {
      this.loading = false;
    }
  }
}
