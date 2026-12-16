import {
  EDUCATION_LEVELS,
  EDUCATION_RANK_MAP,
  findRegionByCodeOrSlug,
} from "@/lib/constants/india";
import type {
  CriterionEvaluation,
  EducationLevel,
  EligibilityEvaluationResult,
  EligibilityRules,
  OpportunityRecord,
  UserQualificationProfile,
} from "@/types/domain";

export const OFFICIAL_NOTIFICATION_DISCLAIMER =
  "AvsarFinder evaluates structured criteria extracted from available records. The official government notification is always the final authority; matching does not guarantee selection or benefits.";

export function computeAgeOnDate(dateOfBirth: string, referenceDate?: string | null): number | null {
  const dob = new Date(dateOfBirth);
  if (Number.isNaN(dob.getTime())) return null;

  const ref = referenceDate ? new Date(referenceDate) : new Date();
  if (Number.isNaN(ref.getTime())) return null;

  let age = ref.getUTCFullYear() - dob.getUTCFullYear();
  const monthDiff = ref.getUTCMonth() - dob.getUTCMonth();
  if (monthDiff < 0 || (monthDiff === 0 && ref.getUTCDate() < dob.getUTCDate())) {
    age--;
  }
  return age;
}

export function calculateProfileCompletion(profile: UserQualificationProfile | null | undefined): number {
  if (!profile) return 0;
  const fields: (keyof UserQualificationProfile)[] = [
    "dateOfBirth",
    "stateCode",
    "educationLevel",
    "stream",
    "degree",
    "passingYear",
    "percentage",
    "category",
    "gender",
    "employmentStatus",
  ];
  let filled = 0;
  for (const field of fields) {
    const val = profile[field];
    if (val !== null && val !== undefined && String(val).trim() !== "") {
      filled++;
    }
  }
  return Math.round((filled / fields.length) * 100);
}

function normalizeToken(value: string): string {
  return value.trim().toLowerCase().replace(/[^a-z0-9+]/g, "");
}

function matchesAnyToken(userVal: string, acceptedList: string[]): boolean {
  const normUser = normalizeToken(userVal);
  if (!normUser) return false;
  return acceptedList.some((acc) => {
    const normAcc = normalizeToken(acc);
    if (normAcc === "any" || normAcc === "all") return true;
    return normUser === normAcc || normUser.includes(normAcc) || normAcc.includes(normUser);
  });
}

function getEducationLabel(level?: EducationLevel | null): string {
  if (!level) return "Not specified";
  return EDUCATION_LEVELS.find((l) => l.value === level)?.label ?? level;
}

/**
 * Deterministic eligibility matching engine.
 * Never invents conditions and never assumes eligibility when required fields are missing.
 */
export function evaluateEligibility(
  opportunity: OpportunityRecord,
  profile: UserQualificationProfile | null | undefined
): EligibilityEvaluationResult {
  const rules: EligibilityRules = opportunity.eligibilityRules ?? {};
  const criteria: CriterionEvaluation[] = [];
  const missingFields: string[] = [];

  const user: UserQualificationProfile = profile ?? {};

  // 1. Educational Qualification Check
  const hasEduRule =
    Boolean(rules.minEducationLevel) ||
    Boolean(rules.acceptedEducationLevels && rules.acceptedEducationLevels.length > 0);

  if (hasEduRule) {
    const acceptedLevels = rules.acceptedEducationLevels ?? [];
    const minLevel = rules.minEducationLevel;
    const reqDisplay =
      acceptedLevels.length > 0
        ? acceptedLevels.map(getEducationLabel).join(" or ")
        : getEducationLabel(minLevel);

    if (!user.educationLevel) {
      missingFields.push("Educational Qualification");
      criteria.push({
        criterion: "education",
        label: "Education Level",
        status: "unknown",
        reason: `Requires ${reqDisplay}, but your educational qualification is not provided.`,
        requiredValue: reqDisplay,
      });
    } else {
      const userRank = EDUCATION_RANK_MAP[user.educationLevel];
      let passes = false;

      if (acceptedLevels.length > 0 && acceptedLevels.includes(user.educationLevel)) {
        passes = true;
      } else if (minLevel) {
        const minRank = EDUCATION_RANK_MAP[minLevel];
        passes = userRank >= minRank;
      }

      criteria.push({
        criterion: "education",
        label: "Education Level",
        status: passes ? "pass" : "fail",
        reason: passes
          ? `Your qualification (${getEducationLabel(user.educationLevel)}) meets the requirement (${reqDisplay}).`
          : `Requires ${reqDisplay}; your profile lists ${getEducationLabel(user.educationLevel)}.`,
        userValue: getEducationLabel(user.educationLevel),
        requiredValue: reqDisplay,
      });
    }
  }

  // 2. Stream / Degree Requirement Check
  const hasStreamRule = Boolean(rules.acceptedStreams && rules.acceptedStreams.length > 0);
  const hasDegreeRule = Boolean(rules.acceptedDegrees && rules.acceptedDegrees.length > 0);
  if (hasStreamRule || hasDegreeRule) {
    const acceptedStreams = rules.acceptedStreams ?? [];
    const acceptedDegrees = rules.acceptedDegrees ?? [];
    const isAnyStream = acceptedStreams.some((s) => normalizeToken(s) === "any");
    const isAnyDegree = acceptedDegrees.some((d) => normalizeToken(d) === "any");

    const reqParts: string[] = [];
    if (acceptedDegrees.length) reqParts.push(`Degrees: ${acceptedDegrees.join(", ")}`);
    if (acceptedStreams.length) reqParts.push(`Streams: ${acceptedStreams.join(", ")}`);
    const reqText = reqParts.join(" | ");

    if (isAnyStream && !hasDegreeRule) {
      criteria.push({
        criterion: "stream_degree",
        label: "Stream / Degree",
        status: "pass",
        reason: "Any academic stream is accepted by this notification.",
        userValue: user.stream || user.degree || "Any",
        requiredValue: reqText,
      });
    } else if (isAnyDegree && !hasStreamRule) {
      criteria.push({
        criterion: "stream_degree",
        label: "Stream / Degree",
        status: "pass",
        reason: "Any degree in the specified qualification tier is accepted.",
        userValue: user.degree || user.stream || "Any",
        requiredValue: reqText,
      });
    } else if (!user.stream && !user.degree) {
      missingFields.push("Stream or Degree");
      criteria.push({
        criterion: "stream_degree",
        label: "Stream / Degree",
        status: "unknown",
        reason: `Notification specifies (${reqText}), which is not filled in your profile.`,
        requiredValue: reqText,
      });
    } else {
      const degreePass =
        !hasDegreeRule ||
        isAnyDegree ||
        (user.degree ? matchesAnyToken(user.degree, acceptedDegrees) : false);
      const streamPass =
        !hasStreamRule ||
        isAnyStream ||
        (user.stream ? matchesAnyToken(user.stream, acceptedStreams) : false);

      if ((hasDegreeRule && !user.degree && !isAnyDegree) || (hasStreamRule && !user.stream && !isAnyStream)) {
        missingFields.push(hasDegreeRule && !user.degree ? "Degree" : "Stream");
        criteria.push({
          criterion: "stream_degree",
          label: "Stream / Degree",
          status: "unknown",
          reason: `Need both stream/degree details to verify against: ${reqText}.`,
          userValue: [user.degree, user.stream].filter(Boolean).join(" / "),
          requiredValue: reqText,
        });
      } else if (degreePass && streamPass) {
        criteria.push({
          criterion: "stream_degree",
          label: "Stream / Degree",
          status: "pass",
          reason: `Your degree/stream (${[user.degree, user.stream].filter(Boolean).join(" / ")}) matches ${reqText}.`,
          userValue: [user.degree, user.stream].filter(Boolean).join(" / "),
          requiredValue: reqText,
        });
      } else {
        criteria.push({
          criterion: "stream_degree",
          label: "Stream / Degree",
          status: "fail",
          reason: `Your profile (${[user.degree, user.stream].filter(Boolean).join(" / ")}) does not match required ${reqText}.`,
          userValue: [user.degree, user.stream].filter(Boolean).join(" / "),
          requiredValue: reqText,
        });
      }
    }
  }

  // 3. Minimum Percentage Check
  if (rules.minPercentage !== null && rules.minPercentage !== undefined) {
    if (user.percentage === null || user.percentage === undefined) {
      missingFields.push("Marks Percentage");
      criteria.push({
        criterion: "percentage",
        label: "Minimum Percentage",
        status: "unknown",
        reason: `Requires at least ${rules.minPercentage}% marks; your percentage is not specified.`,
        requiredValue: `>= ${rules.minPercentage}%`,
      });
    } else {
      const pass = user.percentage >= rules.minPercentage;
      criteria.push({
        criterion: "percentage",
        label: "Minimum Percentage",
        status: pass ? "pass" : "fail",
        reason: pass
          ? `Your score (${user.percentage}%) meets the minimum ${rules.minPercentage}% cutoff.`
          : `Your score (${user.percentage}%) is below the required ${rules.minPercentage}%.`,
        userValue: `${user.percentage}%`,
        requiredValue: `>= ${rules.minPercentage}%`,
      });
    }
  }

  // 4. Age & Explicit Category Age Relaxation Check
  const hasMinAge = rules.minAge !== null && rules.minAge !== undefined;
  const hasMaxAge = rules.maxAge !== null && rules.maxAge !== undefined;

  if (hasMinAge || hasMaxAge) {
    if (!user.dateOfBirth) {
      missingFields.push("Date of Birth");
      criteria.push({
        criterion: "age",
        label: "Age Limit",
        status: "unknown",
        reason: `Age range is ${hasMinAge ? rules.minAge : "N/A"}–${hasMaxAge ? rules.maxAge : "N/A"} years; enter Date of Birth to check.`,
        requiredValue: `${hasMinAge ? rules.minAge : "Any"} to ${hasMaxAge ? rules.maxAge : "Any"} years`,
      });
    } else {
      const age = computeAgeOnDate(user.dateOfBirth, rules.ageCutoffDate);
      if (age === null) {
        missingFields.push("Valid Date of Birth");
        criteria.push({
          criterion: "age",
          label: "Age Limit",
          status: "unknown",
          reason: "Date of birth format could not be evaluated.",
        });
      } else {
        const relaxationMap = rules.ageRelaxationRules ?? {};
        const userCat = user.category;
        const relaxationYears =
          userCat && typeof relaxationMap[userCat] === "number"
            ? relaxationMap[userCat]
            : 0;
        const effectiveMaxAge = hasMaxAge ? (rules.maxAge as number) + relaxationYears : null;

        const minOk = !hasMinAge || age >= (rules.minAge as number);
        const maxOk = effectiveMaxAge === null || age <= effectiveMaxAge;

        if (!userCat && hasMaxAge && Object.keys(relaxationMap).length > 0 && age > (rules.maxAge as number)) {
          missingFields.push("Social Category (for age relaxation)");
          criteria.push({
            criterion: "age",
            label: "Age Limit",
            status: "unknown",
            reason: `Your age (${age}) exceeds base upper limit (${rules.maxAge}), and category relaxation exists in rules; specify your category to evaluate.`,
            userValue: `${age} yrs`,
            requiredValue: `${rules.minAge ?? 0}–${rules.maxAge} yrs (+ relaxation if applicable)`,
          });
        } else if (minOk && maxOk) {
          criteria.push({
            criterion: "age",
            label: "Age Limit",
            status: "pass",
            reason:
              relaxationYears > 0
                ? `Age ${age} is within limit (${rules.minAge ?? 0}–${rules.maxAge} yrs + ${relaxationYears} yrs ${userCat} relaxation = ${effectiveMaxAge} yrs).`
                : `Age ${age} is within the allowed range (${rules.minAge ?? 0}–${rules.maxAge ?? "No upper limit"} yrs).`,
            userValue: `${age} yrs`,
            requiredValue: `${rules.minAge ?? 0}–${effectiveMaxAge ?? "No limit"} yrs`,
          });
        } else {
          criteria.push({
            criterion: "age",
            label: "Age Limit",
            status: "fail",
            reason: !minOk
              ? `Calculated age (${age}) is below the minimum required age (${rules.minAge}).`
              : `Calculated age (${age}) exceeds the effective maximum limit (${effectiveMaxAge} yrs).`,
            userValue: `${age} yrs`,
            requiredValue: `${rules.minAge ?? 0}–${effectiveMaxAge ?? "No limit"} yrs`,
          });
        }
      }
    }
  }

  // 5. Category Check
  if (rules.allowedCategories && rules.allowedCategories.length > 0) {
    if (!user.category) {
      missingFields.push("Social Category");
      criteria.push({
        criterion: "category",
        label: "Category Eligibility",
        status: "unknown",
        reason: `Restricted to categories: ${rules.allowedCategories.join(", ")}.`,
        requiredValue: rules.allowedCategories.join(", "),
      });
    } else {
      const pass = matchesAnyToken(user.category, rules.allowedCategories);
      criteria.push({
        criterion: "category",
        label: "Category Eligibility",
        status: pass ? "pass" : "fail",
        reason: pass
          ? `Your category (${user.category}) is eligible.`
          : `Only open to ${rules.allowedCategories.join(", ")}; your profile lists ${user.category}.`,
        userValue: user.category,
        requiredValue: rules.allowedCategories.join(", "),
      });
    }
  }

  // 6. State / Domicile Check
  const stateRestricted =
    Boolean(rules.domicileRequired) ||
    Boolean(rules.eligibleStates && rules.eligibleStates.length > 0) ||
    (!opportunity.isNational && Boolean(opportunity.stateCode) && opportunity.stateCode !== "IN");

  if (stateRestricted) {
    const allowedStates =
      rules.eligibleStates && rules.eligibleStates.length > 0
        ? rules.eligibleStates
        : opportunity.stateCode
          ? [opportunity.stateCode]
          : [];

    const reqStateNames = allowedStates
      .map((s) => findRegionByCodeOrSlug(s)?.name ?? s)
      .join(", ");

    if (!user.stateCode) {
      missingFields.push("State / Domicile");
      criteria.push({
        criterion: "state_domicile",
        label: "State / Domicile",
        status: "unknown",
        reason: `Restricted to ${reqStateNames || "specific state"}; select your state in your profile.`,
        requiredValue: reqStateNames,
      });
    } else {
      const userStateUpper = user.stateCode.toUpperCase();
      const statePass = allowedStates.some((s) => s.toUpperCase() === userStateUpper || s.toUpperCase() === "IN");
      if (!statePass) {
        criteria.push({
          criterion: "state_domicile",
          label: "State / Domicile",
          status: "fail",
          reason: `This opportunity is restricted to ${reqStateNames}; your profile state is ${findRegionByCodeOrSlug(user.stateCode)?.name ?? user.stateCode}.`,
          userValue: findRegionByCodeOrSlug(user.stateCode)?.name ?? user.stateCode,
          requiredValue: reqStateNames,
        });
      } else if (rules.domicileRequired && user.isDomicileVerified === false) {
        criteria.push({
          criterion: "state_domicile",
          label: "State / Domicile",
          status: "pass",
          reason: `Matches state (${findRegionByCodeOrSlug(user.stateCode)?.name ?? user.stateCode}); valid state domicile certificate will be required during verification.`,
          userValue: findRegionByCodeOrSlug(user.stateCode)?.name ?? user.stateCode,
          requiredValue: `${reqStateNames} (Domicile required)`,
        });
      } else {
        criteria.push({
          criterion: "state_domicile",
          label: "State / Domicile",
          status: "pass",
          reason: `State matches ${reqStateNames}.`,
          userValue: findRegionByCodeOrSlug(user.stateCode)?.name ?? user.stateCode,
          requiredValue: reqStateNames,
        });
      }
    }
  }

  // 7. Gender Check
  if (rules.allowedGenders && rules.allowedGenders.length > 0) {
    if (!user.gender || user.gender === "Prefer Not to Say") {
      missingFields.push("Gender");
      criteria.push({
        criterion: "gender",
        label: "Gender Requirement",
        status: "unknown",
        reason: `Specific to ${rules.allowedGenders.join(", ")}; gender is not specified in your profile.`,
        requiredValue: rules.allowedGenders.join(", "),
      });
    } else {
      const pass = matchesAnyToken(user.gender, rules.allowedGenders);
      criteria.push({
        criterion: "gender",
        label: "Gender Requirement",
        status: pass ? "pass" : "fail",
        reason: pass
          ? `Meets gender criterion (${rules.allowedGenders.join(", ")}).`
          : `Restricted to ${rules.allowedGenders.join(", ")}.`,
        userValue: user.gender,
        requiredValue: rules.allowedGenders.join(", "),
      });
    }
  }

  // 8. Family Income Ceiling Check
  if (rules.maxFamilyIncome !== null && rules.maxFamilyIncome !== undefined) {
    if (user.familyIncomeAnnual === null || user.familyIncomeAnnual === undefined) {
      missingFields.push("Annual Family Income");
      criteria.push({
        criterion: "family_income",
        label: "Annual Family Income",
        status: "unknown",
        reason: `Requires annual family income <= INR ${rules.maxFamilyIncome.toLocaleString("en-IN")}.`,
        requiredValue: `<= INR ${rules.maxFamilyIncome.toLocaleString("en-IN")}`,
      });
    } else {
      const pass = user.familyIncomeAnnual <= rules.maxFamilyIncome;
      criteria.push({
        criterion: "family_income",
        label: "Annual Family Income",
        status: pass ? "pass" : "fail",
        reason: pass
          ? `Annual family income (INR ${user.familyIncomeAnnual.toLocaleString("en-IN")}) is within ceiling (INR ${rules.maxFamilyIncome.toLocaleString("en-IN")}).`
          : `Annual family income (INR ${user.familyIncomeAnnual.toLocaleString("en-IN")}) exceeds ceiling (INR ${rules.maxFamilyIncome.toLocaleString("en-IN")}).`,
        userValue: `INR ${user.familyIncomeAnnual.toLocaleString("en-IN")}`,
        requiredValue: `<= INR ${rules.maxFamilyIncome.toLocaleString("en-IN")}`,
      });
    }
  }

  // 9. Work Experience Check
  if (rules.minExperienceYears !== null && rules.minExperienceYears !== undefined && rules.minExperienceYears > 0) {
    if (user.workExperienceYears === null || user.workExperienceYears === undefined) {
      missingFields.push("Work Experience");
      criteria.push({
        criterion: "experience",
        label: "Work Experience",
        status: "unknown",
        reason: `Requires at least ${rules.minExperienceYears} years of experience.`,
        requiredValue: `>= ${rules.minExperienceYears} years`,
      });
    } else {
      const pass = user.workExperienceYears >= rules.minExperienceYears;
      criteria.push({
        criterion: "experience",
        label: "Work Experience",
        status: pass ? "pass" : "fail",
        reason: pass
          ? `Your experience (${user.workExperienceYears} yrs) meets the minimum ${rules.minExperienceYears} yrs requirement.`
          : `Requires at least ${rules.minExperienceYears} yrs experience; your profile lists ${user.workExperienceYears} yrs.`,
        userValue: `${user.workExperienceYears} yrs`,
        requiredValue: `>= ${rules.minExperienceYears} yrs`,
      });
    }
  }

  // 10. Additional Qualifications (NET/GATE/CTET/TET/CCC etc.)
  if (rules.requiredAdditionalQualifications && rules.requiredAdditionalQualifications.length > 0) {
    const userExtras = user.additionalQualifications ?? [];
    const reqExtras = rules.requiredAdditionalQualifications;
    if (userExtras.length === 0) {
      missingFields.push(`Additional Qualifications (${reqExtras.join(", ")})`);
      criteria.push({
        criterion: "additional_qualifications",
        label: "Additional Certifications",
        status: "unknown",
        reason: `Requires ${reqExtras.join(" / ")}; add certifications if held.`,
        requiredValue: reqExtras.join(", "),
      });
    } else {
      const matched = reqExtras.some((req) => matchesAnyToken(req, userExtras));
      criteria.push({
        criterion: "additional_qualifications",
        label: "Additional Certifications",
        status: matched ? "pass" : "fail",
        reason: matched
          ? `Your additional qualifications include a required credential (${reqExtras.join(", ")}).`
          : `Requires ${reqExtras.join(", ")}; not found in your additional qualifications.`,
        userValue: userExtras.join(", "),
        requiredValue: reqExtras.join(", "),
      });
    }
  }

  // Determine overall 4-bucket classification deterministically
  const failCount = criteria.filter((c) => c.status === "fail").length;
  const unknownCount = criteria.filter((c) => c.status === "unknown").length;
  const passCount = criteria.filter((c) => c.status === "pass").length;

  let overallStatus: EligibilityEvaluationResult["overallStatus"];
  let summaryReason: string;

  if (failCount > 0) {
    overallStatus = "not_eligible";
    const firstFail = criteria.find((c) => c.status === "fail");
    summaryReason = firstFail?.reason ?? "One or more official eligibility criteria are not met.";
  } else if (criteria.length === 0) {
    overallStatus = "requires_more_info";
    summaryReason =
      "Structured eligibility rules have not yet been parsed from the official notification. Inspect the official notice directly.";
  } else if (unknownCount > 0 && passCount === 0) {
    overallStatus = "requires_more_info";
    summaryReason = `Provide ${missingFields.slice(0, 3).join(", ")} in your profile to determine eligibility.`;
  } else if (unknownCount > 0) {
    overallStatus = "potentially_eligible";
    summaryReason = `Matched ${passCount} criteria; verify ${missingFields.slice(0, 3).join(", ")} and additional official conditions.`;
  } else if (rules.otherConditions && rules.otherConditions.length > 0) {
    overallStatus = "potentially_eligible";
    summaryReason = `All ${passCount} structured criteria match; check ${rules.otherConditions.length} additional official condition(s) in the notice.`;
  } else {
    overallStatus = "eligible";
    summaryReason = `All ${passCount} evaluated eligibility criteria match your profile.`;
  }

  const totalChecked = Math.max(criteria.length, 1);
  const rawScore =
    failCount > 0
      ? Math.max(5, Math.round((passCount / totalChecked) * 40))
      : Math.round(((passCount + unknownCount * 0.4) / totalChecked) * 100);

  return {
    overallStatus,
    matchScore: Math.min(100, Math.max(0, rawScore)),
    criteria,
    missingFields,
    summaryReason,
    disclaimer: OFFICIAL_NOTIFICATION_DISCLAIMER,
  };
}
