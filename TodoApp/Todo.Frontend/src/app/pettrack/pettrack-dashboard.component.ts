import { Component, Inject, OnInit } from '@angular/core';
import { HttpClient } from '@angular/common/http';

interface Pet { id: string; name: string; species: string; vaccinationCount: number; }
interface Alert { message: string; severity: string; createdAtUtc: string; }

@Component({ selector: 'app-pettrack-dashboard', templateUrl: './pettrack-dashboard.component.html' })
export class PetTrackDashboardComponent implements OnInit {
  pets: Pet[] = [];
  alerts: Alert[] = [];
  loading = true;
  error = '';
  pet = { name: '', species: '', breed: '', birthDate: '' };

  constructor(private http: HttpClient, @Inject('apiUrl') private apiUrl: string) {}

  ngOnInit(): void { this.refresh(); }
  refresh(): void {
    this.loading = true;
    this.http.get<{ pets: Pet[]; alerts: Alert[] }>(`${this.apiUrl}PetTrack/GetDashboard`).subscribe({
      next: value => { this.pets = value.pets; this.alerts = value.alerts; this.loading = false; },
      error: () => { this.error = 'Veriler yüklenemedi. Lütfen giriş yaptığınızdan emin olun.'; this.loading = false; }
    });
  }
  addPet(): void {
    if (!this.pet.name || !this.pet.species) return;
    this.http.post(`${this.apiUrl}PetTrack/CreatePet`, { ...this.pet, birthDate: this.pet.birthDate || null }).subscribe({
      next: () => { this.pet = { name: '', species: '', breed: '', birthDate: '' }; this.refresh(); },
      error: () => this.error = 'Evcil hayvan kaydedilemedi.'
    });
  }
  loadDemoData(): void {
    this.http.post(`${this.apiUrl}PetTrack/SeedDemoData`, {}).subscribe({
      next: () => this.refresh(),
      error: () => this.error = 'Örnek veriler yalnızca boş bir hesapta yüklenebilir.'
    });
  }
}
