import { CUSTOM_ELEMENTS_SCHEMA, NgModule } from '@angular/core';
import { BrowserModule } from '@angular/platform-browser';
import { BrowserAnimationsModule } from '@angular/platform-browser/animations';
import { HTTP_INTERCEPTORS, provideHttpClient, withInterceptorsFromDi } from '@angular/common/http';
import { JwtModule, JwtHelperService } from '@auth0/angular-jwt';
import { MessageService, ConfirmationService } from 'primeng/api';
import { AppRoutingModule } from './app-rotuting.module';
import { AppComponent } from './app.component';
import { AuthInterceptor } from './todo/interceptor/auth.interceptor';
import { ErrorInterceptor } from './todo/interceptor/error.interceptor';
import { AppLayoutModule } from './todo/layout/app.layout.module';
import { AuthGuard } from './todo/login/guard/auth.guard';
import { RoleGuard } from './todo/login/guard/role.guard';
import { DecodeService } from './todo/service/decode.service';

@NgModule({
  declarations: [
    AppComponent,
  ],
  imports: [
    BrowserModule,
    BrowserAnimationsModule,
    AppRoutingModule,
    AppLayoutModule,
    JwtModule.forRoot({
      config: {
        tokenGetter: () => localStorage.getItem('sbToken'),
      },
    }),
  ],
  providers: [
    { provide: 'apiUrl', useValue: 'https://localhost:7054/api/' },
    { provide: HTTP_INTERCEPTORS, useClass: AuthInterceptor, multi: true },
    { provide: HTTP_INTERCEPTORS, useClass: ErrorInterceptor, multi: true },
    provideHttpClient(withInterceptorsFromDi()),
    MessageService,
    ConfirmationService,
    DecodeService,
    JwtHelperService,
    AuthGuard,
    RoleGuard,
  ],
  exports: [AppComponent],
  bootstrap: [AppComponent],
  schemas: [CUSTOM_ELEMENTS_SCHEMA]
})
export class AppModule { }
