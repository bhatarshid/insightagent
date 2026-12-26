import { BadRequestError } from "../common/errors/app-error.js";
import type {
  EvidenceRecord,
  EvidenceRepository,
} from "../repositories/evidence.repository.js";
import type { FindingEvidenceRepository } from "../repositories/finding-evidence.repository.js";
import type {
  FindingRecord,
  FindingRepository,
  FindingType,
} from "../repositories/finding.repository.js";

export interface RecordEvidenceInput {
  agentRunId: string;
  toolExecutionId: string;
  description: string;
  data: Record<string, unknown>;
}

export interface RecordFindingInput {
  agentRunId: string;
  type: FindingType;
  statement: string;
  evidenceIds?: string[];
}

export interface FindingWithEvidence extends FindingRecord {
  evidenceIds: string[];
}

export interface EvidenceFindingServiceDependencies {
  evidenceRepository: Pick<EvidenceRepository, "create" | "listByAgentRun">;
  findingRepository: Pick<FindingRepository, "create" | "listByAgentRun">;
  findingEvidenceRepository: Pick<
    FindingEvidenceRepository,
    "link" | "listEvidenceIdsByFinding"
  >;
}

export class EvidenceFindingService {
  private readonly evidenceRepository: EvidenceFindingServiceDependencies["evidenceRepository"];
  private readonly findingRepository: EvidenceFindingServiceDependencies["findingRepository"];
  private readonly findingEvidenceRepository: EvidenceFindingServiceDependencies["findingEvidenceRepository"];

  constructor(deps: EvidenceFindingServiceDependencies) {
    this.evidenceRepository = deps.evidenceRepository;
    this.findingRepository = deps.findingRepository;
    this.findingEvidenceRepository = deps.findingEvidenceRepository;
  }

  public async recordEvidence(
    input: RecordEvidenceInput
  ): Promise<EvidenceRecord> {
    return this.evidenceRepository.create({
      agentRunId: input.agentRunId,
      toolExecutionId: input.toolExecutionId,
      description: input.description,
      data: input.data,
    });
  }

  public async recordFinding(
    input: RecordFindingInput
  ): Promise<FindingWithEvidence> {
    const uniqueEvidenceIds = [...new Set(input.evidenceIds ?? [])];

    if (input.type === "fact" && uniqueEvidenceIds.length === 0) {
      throw new BadRequestError(
        "Fact findings must reference at least one evidence record",
        "UNSUPPORTED_FACT"
      );
    }

    if (uniqueEvidenceIds.length > 0) {
      const runEvidence = await this.evidenceRepository.listByAgentRun(
        input.agentRunId
      );
      const validIds = new Set(runEvidence.map((item) => item.id));
      const invalidIds = uniqueEvidenceIds.filter((id) => !validIds.has(id));

      if (invalidIds.length > 0) {
        throw new BadRequestError(
          "Finding references evidence that does not belong to this agent run",
          "INVALID_EVIDENCE_REFERENCE"
        );
      }
    }

    const finding = await this.findingRepository.create({
      agentRunId: input.agentRunId,
      type: input.type,
      statement: input.statement,
    });

    for (const evidenceId of uniqueEvidenceIds) {
      await this.findingEvidenceRepository.link(finding.id, evidenceId);
    }

    return {
      ...finding,
      evidenceIds: uniqueEvidenceIds,
    };
  }

  public async listRunEvidenceAndFindings(agentRunId: string): Promise<{
    evidence: EvidenceRecord[];
    findings: FindingWithEvidence[];
  }> {
    const [evidence, findings] = await Promise.all([
      this.evidenceRepository.listByAgentRun(agentRunId),
      this.findingRepository.listByAgentRun(agentRunId),
    ]);

    const findingsWithEvidence: FindingWithEvidence[] = await Promise.all(
      findings.map(async (finding) => ({
        ...finding,
        evidenceIds:
          await this.findingEvidenceRepository.listEvidenceIdsByFinding(
            finding.id
          ),
      }))
    );

    return {
      evidence,
      findings: findingsWithEvidence,
    };
  }
}
