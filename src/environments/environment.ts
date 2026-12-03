/** Development settings; production builds replace this file with environment.prod.ts. */
export const environment = {
  production: false,
  // EmailJS public keys are meant for client-side use; they are rate-limited and domain-bound.
  emailJs: {
    serviceId: "service_cvyf4pk",
    templateId: "template_1cbxfpl",
    publicKey: "uxjMVOPJ12-pBwK7L",
  },
  assets: {
    dracoPath: "assets/draco/",
    models: {
      heroModel: "assets/models/vienna-lowe.glb",
    },
  },
};
