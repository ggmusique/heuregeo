import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { DashboardPanel } from "../../components/dashboard/DashboardPanel";

describe("DashboardPanel — graphique local", () => {
  it("affiche le graphique et le sélecteur de patron sans charger Chart.js depuis un CDN", () => {
    render(
      <DashboardPanel
        patrons={[{ id: "p1", nom: "Atelier", user_id: "u1" } as never]}
      />,
    );

    expect(screen.getByRole("img", { name: "Graphique du chiffre d'affaires sur 3 mois" })).toBeInTheDocument();
    expect(screen.getByRole("combobox")).toBeInTheDocument();
    expect(document.querySelector('script[src*="cdnjs.cloudflare.com"]')).toBeNull();
    expect(document.querySelector('script[src*="chart.js"]')).toBeNull();
  });
});
