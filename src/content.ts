// All site copy lives here. "TODO:" strings are placeholders the owner must fill in; never invent facts.

export const hero = {
  headline: "Backend developer: Python, Go, AWS",
  pitch:
    "I'm a 3rd-year student in India who builds backends and cloud infrastructure. I interned at Maruti Suzuki and now take on freelance projects alongside college.",
  cta: { label: "Work with me", href: "#clients" },
};

export const services = [
  {
    title: "Go & Python APIs and microservices",
    description: "Clean, tested services with auth, events and clear contracts.",
    price: "TODO: price/timeline",
  },
  {
    title: "AWS infrastructure with Terraform",
    description: "Repeatable cloud setups: load balancers, auto-scaling, IAM and secrets.",
    price: "TODO: price/timeline",
  },
  {
    title: "Queues & background workers (SQS)",
    description: "Reliable async processing so slow jobs never block your API.",
    price: "TODO: price/timeline",
  },
  {
    title: "CI/CD and deployment",
    description: "Automated test and release pipelines so shipping is boring.",
    price: "TODO: price/timeline",
  },
];

export const projects = [
  {
    name: "sat-drive",
    problem: "TODO: the problem it solves",
    solution:
      "Go microservices (auth, events) hand work to a Python face-recognition worker through SQS. Terraform on AWS provisions the ALB, auto-scaling groups including GPU instances, SQS, IAM and SSM, with CI on top.",
    result: "TODO: real numbers",
    myRole: "TODO: exactly what I built",
    credit: "Built with TODO: collaborator names",
    tech: ["Go", "Python", "AWS", "Terraform", "SQS"],
    repoUrl: "TODO",
  },
];

export const experience = [
  {
    title: "Maruti Suzuki, intern",
    detail: "TODO: what I did, within NDA",
  },
  {
    title: "sat-drive, team project",
    detail: "Go and Python microservices on AWS. See Portfolio for my role and collaborators.",
  },
];

export const workWithMe = {
  steps: [
    "Intro call: we talk through what you need.",
    "Statement of Work: scope, price and timeline in writing.",
    "Build with regular updates until it ships.",
  ],
  contacts: [
    { label: "Email", value: "TODO: email", href: "mailto:TODO@example.com" },
    { label: "WhatsApp", value: "TODO: WhatsApp", href: "https://wa.me/TODO" },
    { label: "LinkedIn", value: "TODO: LinkedIn", href: "https://www.linkedin.com/in/TODO" },
    { label: "GitHub", value: "TODO: GitHub", href: "https://github.com/TODO" },
  ],
};
