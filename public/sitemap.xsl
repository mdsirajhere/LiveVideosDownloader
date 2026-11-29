<?xml version="1.0" encoding="UTF-8"?>
<xsl:stylesheet version="1.0" 
                xmlns:html="http://www.w3.org/TR/REC-html40"
                xmlns:sitemap="http://www.sitemaps.org/schemas/sitemap/0.9"
                xmlns:xhtml="http://www.w3.org/1999/xhtml"
                xmlns:xsl="http://www.w3.org/1999/XSL/Transform">
  <xsl:output method="html" version="1.0" encoding="UTF-8" indent="yes"/>

  <xsl:template match="/">
    <html lang="en">
      <head>
        <meta charset="UTF-8"/>
        <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
        <title>XML Sitemap — Live Video Downloader</title>
        <link rel="icon" type="image/svg+xml" href="/favicon.svg"/>
        <style>
          :root {
            --bg: #0b0f19;
            --surface: #111827;
            --surface-hover: #1f2937;
            --border: #374151;
            --primary: #0d9488;
            --primary-light: #14b8a6;
            --text-main: #f9fafb;
            --text-muted: #9ca3af;
            --font-sans: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;
            --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
          }
          * {
            box-sizing: border-box;
            margin: 0;
            padding: 0;
          }
          body {
            background-color: var(--bg);
            color: var(--text-main);
            font-family: var(--font-sans);
            font-size: 14px;
            line-height: 1.6;
            padding: 32px 16px;
          }
          .container {
            max-width: 1080px;
            margin: 0 auto;
          }
          header {
            margin-bottom: 28px;
            padding-bottom: 20px;
            border-bottom: 1px solid var(--border);
          }
          .brand-row {
            display: flex;
            align-items: center;
            gap: 12px;
            margin-bottom: 12px;
          }
          .logo-badge {
            width: 36px;
            height: 36px;
            border-radius: 8px;
            background: linear-gradient(135deg, #0d9488, #059669);
            display: flex;
            align-items: center;
            justify-content: center;
            font-weight: 700;
            color: #fff;
            font-size: 16px;
          }
          h1 {
            font-size: 24px;
            font-weight: 700;
            color: var(--text-main);
          }
          .subtitle {
            color: var(--text-muted);
            font-size: 14px;
            margin-top: 4px;
          }
          .stats-grid {
            display: grid;
            grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
            gap: 16px;
            margin: 24px 0;
          }
          .stat-card {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 10px;
            padding: 16px 20px;
          }
          .stat-label {
            font-size: 12px;
            color: var(--text-muted);
            text-transform: uppercase;
            letter-spacing: 0.05em;
            margin-bottom: 4px;
          }
          .stat-value {
            font-size: 22px;
            font-weight: 700;
            color: var(--primary-light);
          }
          .info-box {
            background: rgba(13, 148, 136, 0.1);
            border: 1px solid rgba(20, 184, 166, 0.3);
            border-radius: 8px;
            padding: 14px 18px;
            color: #ccfbf1;
            font-size: 13px;
            margin-bottom: 24px;
          }
          .table-wrapper {
            background: var(--surface);
            border: 1px solid var(--border);
            border-radius: 10px;
            overflow-x: auto;
            box-shadow: 0 4px 6px -1px rgba(0, 0, 0, 0.3);
          }
          table {
            width: 100%;
            border-collapse: collapse;
            text-align: left;
          }
          th {
            background: #1f2937;
            padding: 14px 18px;
            font-size: 12px;
            font-weight: 600;
            color: #d1d5db;
            text-transform: uppercase;
            letter-spacing: 0.05em;
            border-bottom: 1px solid var(--border);
          }
          td {
            padding: 14px 18px;
            border-bottom: 1px solid var(--border);
            color: var(--text-main);
            vertical-align: middle;
          }
          tr:last-child td {
            border-bottom: none;
          }
          tr:hover td {
            background: var(--surface-hover);
          }
          .url-link {
            color: var(--primary-light);
            text-decoration: none;
            font-weight: 500;
            word-break: break-all;
          }
          .url-link:hover {
            text-decoration: underline;
          }
          .badge {
            display: inline-block;
            padding: 3px 8px;
            border-radius: 4px;
            font-size: 11px;
            font-weight: 600;
            text-transform: uppercase;
          }
          .badge-daily {
            background: rgba(34, 197, 94, 0.15);
            color: #4ade80;
            border: 1px solid rgba(74, 222, 128, 0.3);
          }
          .badge-monthly {
            background: rgba(59, 130, 246, 0.15);
            color: #60a5fa;
            border: 1px solid rgba(96, 165, 250, 0.3);
          }
          .badge-priority {
            font-family: var(--font-mono);
            background: rgba(245, 158, 11, 0.15);
            color: #fbbf24;
            border: 1px solid rgba(251, 191, 36, 0.3);
          }
          .date-cell {
            font-family: var(--font-mono);
            font-size: 13px;
            color: var(--text-muted);
          }
          .alternates-pill {
            display: inline-block;
            font-size: 11px;
            padding: 2px 7px;
            border-radius: 12px;
            background: #374151;
            color: #d1d5db;
          }
          footer {
            margin-top: 32px;
            text-align: center;
            color: var(--text-muted);
            font-size: 13px;
          }
          footer a {
            color: var(--primary-light);
            text-decoration: none;
          }
          footer a:hover {
            text-decoration: underline;
          }
        </style>
      </head>
      <body>
        <div class="container">
          <header>
            <div class="brand-row">
              <div class="logo-badge">LVD</div>
              <div>
                <h1>Live Video Downloader &#8212; XML Sitemap</h1>
                <p class="subtitle">Search Engine Index Protocol (sitemaps.org) &#8226; Verified Canonical Index</p>
              </div>
            </div>
          </header>

          <div class="info-box">
            &#9432; <strong>Search Engine Notice:</strong> This XML sitemap is actively parsed by Googlebot, Bingbot, Yandexbot, DuckDuckBot, and Applebot. The human-friendly layout below is rendered dynamically in your browser via XSLT.
          </div>

          <div class="stats-grid">
            <div class="stat-card">
              <div class="stat-label">Total Indexed Pages</div>
              <div class="stat-value"><xsl:value-of select="count(sitemap:urlset/sitemap:url)"/> Pages</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Supported Languages</div>
              <div class="stat-value">10 Languages</div>
            </div>
            <div class="stat-card">
              <div class="stat-label">Protocol Standard</div>
              <div class="stat-value">sitemaps.org 0.9</div>
            </div>
          </div>

          <div class="table-wrapper">
            <table>
              <thead>
                <tr>
                  <th style="width: 45%;">Page URL</th>
                  <th style="width: 15%;">Change Frequency</th>
                  <th style="width: 12%;">Priority</th>
                  <th style="width: 15%;">Last Modified</th>
                  <th style="width: 13%;">Alternates</th>
                </tr>
              </thead>
              <tbody>
                <xsl:for-each select="sitemap:urlset/sitemap:url">
                  <tr>
                    <td>
                      <xsl:variable name="itemUrl" select="sitemap:loc"/>
                      <a class="url-link" href="{$itemUrl}">
                        <xsl:value-of select="sitemap:loc"/>
                      </a>
                    </td>
                    <td>
                      <xsl:choose>
                        <xsl:when test="sitemap:changefreq = 'daily'">
                          <span class="badge badge-daily">daily</span>
                        </xsl:when>
                        <xsl:otherwise>
                          <span class="badge badge-monthly"><xsl:value-of select="sitemap:changefreq"/></span>
                        </xsl:otherwise>
                      </xsl:choose>
                    </td>
                    <td>
                      <span class="badge badge-priority"><xsl:value-of select="sitemap:priority"/></span>
                    </td>
                    <td class="date-cell">
                      <xsl:value-of select="sitemap:lastmod"/>
                    </td>
                    <td>
                      <span class="alternates-pill">
                        <xsl:value-of select="count(xhtml:link)"/> langs
                      </span>
                    </td>
                  </tr>
                </xsl:for-each>
              </tbody>
            </table>
          </div>

          <footer>
            <p>&#169; 2026 Live Video Downloader &#8226; <a href="/">Return to Homepage</a> &#8226; <a href="/robots.txt">View robots.txt</a></p>
          </footer>
        </div>
      </body>
    </html>
  </xsl:template>
</xsl:stylesheet>
