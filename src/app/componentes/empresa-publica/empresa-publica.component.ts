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
  cuilCuit?: string;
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
  copiedUrl = false;
  copiedCuit = false;
  copiedEmail = false;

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
    const primary = (this.empresa?.primaryColor || '#1D4ED8').replace('#', '');
    const tint = `#${primary}33`; // color de empresa al ~20% sobre el navy oscuro
    return `linear-gradient(135deg, #05101f 0%, #091a38 50%, ${tint} 100%)`;
  }

  abrirWhatsApp(): void {
    if (!this.empresa?.phone) return;
    const phone = this.empresa.phone.replace(/\D/g, '');
    window.location.href = `whatsapp://send?phone=${phone}`;
  }

  copiarURL(): void {
    this.copiarAlPortapapeles(window.location.href, () => {
      this.copiedUrl = true;
      setTimeout(() => this.copiedUrl = false, 2500);
    });
  }

  copiarCuit(): void {
    if (!this.empresa?.cuilCuit) return;
    this.copiarAlPortapapeles(this.empresa.cuilCuit, () => {
      this.copiedCuit = true;
      setTimeout(() => this.copiedCuit = false, 2500);
    });
  }

  copiarEmail(): void {
    if (!this.empresa?.email) return;
    this.copiarAlPortapapeles(this.empresa.email, () => {
      this.copiedEmail = true;
      setTimeout(() => this.copiedEmail = false, 2500);
    });
  }

  private copiarAlPortapapeles(text: string, onSuccess: () => void): void {
    navigator.clipboard.writeText(text).then(onSuccess).catch(() => {
      try {
        const el = document.createElement('textarea');
        el.value = text;
        el.style.position = 'fixed';
        el.style.left = '-9999px';
        document.body.appendChild(el);
        el.select();
        document.execCommand('copy');
        document.body.removeChild(el);
        onSuccess();
      } catch {}
    });
  }
}
