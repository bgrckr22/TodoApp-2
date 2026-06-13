import { Component, OnInit } from '@angular/core';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../service/auth.service';

@Component({
  selector: 'app-reset-password',
  templateUrl: './reset-password.component.html',
  styleUrls: ['./reset-password.component.scss'],
})
export class ResetPasswordComponent implements OnInit {
  email = '';
  token = '';
  newPassword = '';
  confirmPassword = '';
  showPw = false;
  showConfirmPw = false;
  loading = false;
  errors: Record<string, string> = {};
  success = false;

  pwRules = { length: false, upper: false, lower: false, digit: false, special: false };
  pwStrength = 0;
  pwColor = '#334155';

  constructor(
    private authService: AuthService,
    private route: ActivatedRoute,
    private router: Router,
  ) {}

  ngOnInit(): void {
    this.email = this.route.snapshot.queryParamMap.get('email') ?? '';
    this.token = this.route.snapshot.queryParamMap.get('token') ?? '';
  }

  onPwInput(): void {
    const pw = this.newPassword;
    this.pwRules = {
      length:  pw.length >= 8,
      upper:   /[A-Z]/.test(pw),
      lower:   /[a-z]/.test(pw),
      digit:   /[0-9]/.test(pw),
      special: /[!@#$%^&*()\-_=+\[\]{};':"\\|,.<>\/?]/.test(pw),
    };
    const score = Object.values(this.pwRules).filter(Boolean).length;
    this.pwStrength = score * 20;
    this.pwColor = ['#334155','#ef4444','#f97316','#eab308','#22c55e','#6366f1'][score];
  }

  private validate(): boolean {
    this.errors = {};
    if (!this.email.trim()) this.errors['email'] = 'E-posta gereklidir.';
    if (!this.token.trim()) this.errors['token'] = 'Sıfırlama kodu gereklidir.';
    if (!this.newPassword) { this.errors['password'] = 'Yeni şifre gereklidir.'; }
    else {
      if (!this.pwRules.length)  this.errors['password'] = 'En az 8 karakter gereklidir.';
      else if (!this.pwRules.upper) this.errors['password'] = 'En az bir büyük harf ekleyin.';
      else if (!this.pwRules.lower) this.errors['password'] = 'En az bir küçük harf ekleyin.';
      else if (!this.pwRules.digit) this.errors['password'] = 'En az bir rakam ekleyin.';
      else if (!this.pwRules.special) this.errors['password'] = 'En az bir özel karakter ekleyin.';
    }
    if (!this.confirmPassword) { this.errors['confirm'] = 'Şifre tekrarı gereklidir.'; }
    else if (this.confirmPassword !== this.newPassword) { this.errors['confirm'] = 'Şifreler eşleşmiyor.'; }
    return Object.keys(this.errors).length === 0;
  }

  async submit(): Promise<void> {
    if (!this.validate()) return;
    this.loading = true;
    delete this.errors['server'];
    try {
      await this.authService.resetPassword(this.email.trim(), this.token.trim(), this.newPassword);
      this.success = true;
      setTimeout(() => this.router.navigate(['/login']), 2500);
    } catch (err: any) {
      this.errors['server'] = typeof err === 'string' ? err : 'Şifre sıfırlanamadı.';
    } finally {
      this.loading = false;
    }
  }
}
