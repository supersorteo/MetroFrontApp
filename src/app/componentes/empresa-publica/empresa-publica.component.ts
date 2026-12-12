import { Component, OnInit } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute } from '@angular/router';
import { HttpClient } from '@angular/common/http';
import { APP_API_URL } from '../../core/api/api.config';
import { Title, Meta } from '@angular/platform-browser';

interface EmpresaPublica {
  id: number;
  name: string;
  slug: string;
  phone?: string;
  email?: string;
  description?: string;
  logoUrl?: string;
  website?: string;
  instagram?: string;
  facebook?: string;
  tiktok?: string;
  primaryColor?: string;
  secondaryColor?: string;
  secondaryColor2?: string;
  textColor?: string;
  gradientAngle?: string;
  verificacion?: {
    status: string;
    startsAt?: string;
    expiresAt?: string;
  } | null;
}

@Component({
  selector: 'app-empresa-publica',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './empresa-publica.component.html',
  styleUrl: './empresa-publica.component.scss'
})
export class EmpresaPublicaComponent implements OnInit {
  empresa: EmpresaPublica | null = null;
  loading = true;
  notFound = false;
  copied = false;

  constructor(
    private route: ActivatedRoute,
    private http: HttpClient,
    private titleService: Title,
    private metaService: Meta
  ) {}

  ngOnInit(): void {
    const slug = this.route.snapshot.paramMap.get('slug') || '';
    if (!/^[a-z0-9][a-z0-9-]*[a-z0-9]$|^[a-z0-9]$/i.test(slug)) {
      this.loading = false;
      this.notFound = true;
      return;
    }
    this.http.get<EmpresaPublica>(`${APP_API_URL}/empresa/public/${encodeURIComponent(slug)}`).subscribe({
      next: data => {
        this.empresa = data;
        this.loading = false;
        this.titleService.setTitle(`${data.name} — MetroApp`);
        this.metaService.updateTag({ name: 'description', content: data.description || `Perfil de ${data.name} en MetroApp` });
      },
      error: () => {
        this.loading = false;
        this.notFound = true;
      }
    });
  }

  get isVerified(): boolean {
    return this.empresa?.verificacion?.status === 'ACTIVE';
  }

  get gradientStyle(): string {
    const c1 = this.empresa?.secondaryColor || '#1a3a6e';
    const c2 = this.empresa?.secondaryColor2 || '#0a1f3c';
    const angle = this.empresa?.gradientAngle || '135deg';
    return `linear-gradient(${angle}, ${c1}, ${c2})`;
  }

  abrirWhatsApp(): void {
    if (!this.empresa?.phone) return;
    const phone = this.empresa.phone.replace(/\D/g, '');
    window.open(`https://wa.me/${phone}`, '_blank');
  }

  copiarURL(): void {
    navigator.clipboard.writeText(window.location.href).then(() => {
      this.copied = true;
      setTimeout(() => this.copied = false, 2500);
    }).catch(() => {
      const el = document.createElement('input');
      el.value = window.location.href;
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
      this.copied = true;
      setTimeout(() => this.copied = false, 2500);
    });
  }
}
