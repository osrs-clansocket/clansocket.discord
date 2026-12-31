pub const VERSION: u32 = 4;
const THIRD_VERSION: u32 = 3;
const SECOND_VERSION: u32 = 2;
pub const FIRST_VERSION: u32 = 1;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub enum Version {
    One,
    Two,
    Three,
    Four,
}

impl Version {
    pub const CURRENT: Self = Self::Four;

    #[must_use]
    pub const fn of(number: u32) -> Option<Self> {
        match number {
            FIRST_VERSION => Some(Self::One),
            SECOND_VERSION => Some(Self::Two),
            THIRD_VERSION => Some(Self::Three),
            VERSION => Some(Self::Four),
            _ => None,
        }
    }

    #[must_use]
    pub const fn number(self) -> u32 {
        match self {
            Self::One => FIRST_VERSION,
            Self::Two => SECOND_VERSION,
            Self::Three => THIRD_VERSION,
            Self::Four => VERSION,
        }
    }

    #[must_use]
    pub const fn dialected(self) -> bool {
        matches!(self, Self::Two | Self::Three | Self::Four)
    }

    #[must_use]
    pub const fn rooted_registries(self) -> bool {
        matches!(self, Self::Three | Self::Four)
    }

    #[must_use]
    pub const fn bounded_jurisdiction(self) -> bool {
        matches!(self, Self::Four)
    }
}
